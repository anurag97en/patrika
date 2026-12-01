import { q, one, run, J, istToday, visible } from '../db.js';
import { wrap } from '../auth.js';
import { SOURCES } from '../ingest/sources.js';
import { GROUPS, GS_TOPICS, SYLLABUS, syllabusTags } from '../taxonomy.js';

const SRC_NAME = Object.fromEntries(Object.entries(SOURCES).map(([k, v]) => [k, v.name]));
export const srcName = (r) => SRC_NAME[r.source] || r.source_name || r.source;

export const card = (a) => ({
  id: a.id, slug: a.slug, edition: a.edition, source: a.source, sourceName: srcName(a), type: a.type, private: !!a.owner_id,
  title: a.title, shortTitle: a.short_title, kicker: a.kicker, gs: a.gs_paper, subject: a.subject, page: a.page,
  minutes: a.read_minutes, doNotMiss: !!a.do_not_miss, mains: !!a.mains, reads: a.reads, image: a.image, author: a.author, summary: a.summary,
  relPrelims: a.rel_prelims ?? 5, relMains: a.rel_mains ?? 5, sample: String(a.source_url || '').startsWith('sample:'),
  issue: J(a.mains_angle, {}).issue || null,
  inNews: (J(a.prelims, {}).in_news || []).slice(0, 3).map((n) => n.name),
});

export const CARD_COLS = 'id,slug,edition,source,source_name,source_url,owner_id,type,prelims,mains_angle,rel_prelims,rel_mains,title,short_title,kicker,gs_paper,subject,page,read_minutes,do_not_miss,mains,reads,image,author,summary';
const prefixed = (p) => CARD_COLS.split(',').map((c) => `${p}.${c}`).join(',');
/** Edition order: real reports (feeds, uploads, Telegram) first, the demo's sample reports after them. */
export const EDITION_ORDER = "(source_url LIKE 'sample:%'), position, id";

/** The signed-in user's uploads that have not reached the edition: being read, being added, waiting for a check, or failed today. */
const pendingUploads = async (user) => (user ? (await q(`SELECT id, paper_name, edition, status, progress, error, published, jsonb_array_length(candidates) AS n
  FROM uploads WHERE user_id=? AND ((status NOT IN ('done', 'error') AND created_at > now() - interval '14 days') OR (status='error' AND created_at > now() - interval '1 day'))
  ORDER BY id DESC LIMIT 5`, [user.id]))
  .map((u) => ({ id: u.id, paperName: u.paper_name, edition: u.edition, status: u.status, progress: u.progress, error: u.error, published: u.published, count: u.n })) : []);

function range(t) {
  const d = { day: 1, week: 7, month: 30 }[t];
  if (!d) return '0000-00-00';
  return istToday(new Date(Date.now() - (d - 1) * 864e5));
}

/** "tiger reserve" → "tiger:* & reserve:*" for prefix full-text search. */
export function tsQuery(text) {
  const words = String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words.slice(0, 8).map((w) => `${w}:*`).join(' & ');
}

export function routes(app) {
  app.get('/api/editions', wrap(async (req, res) => {
    res.json(await q(`SELECT edition, COUNT(*)::int AS n FROM articles WHERE ${visible('', req.user)} GROUP BY edition ORDER BY edition DESC LIMIT ?`, [Number(req.query.limit || 400)]));
  }));

  app.get('/api/edition/:date?', wrap(async (req, res) => {
    const V = visible('', req.user);
    const latest = (await one(`SELECT MAX(edition) AS e FROM articles WHERE ${V}`)).e;
    const edition = req.params.date || latest || istToday();
    const rows = await q(`SELECT ${CARD_COLS} FROM articles WHERE edition=? AND ${V} ORDER BY ${EDITION_ORDER}`, [edition]);
    const prev = (await one(`SELECT MAX(edition) AS e FROM articles WHERE edition<? AND ${V}`, [edition])).e;
    const next = (await one(`SELECT MIN(edition) AS e FROM articles WHERE edition>? AND ${V}`, [edition])).e;
    const quiz = await one(`SELECT COUNT(*)::int AS n, COALESCE(json_agg(DISTINCT subject), '[]') AS subjects FROM quiz_questions qq
      WHERE qq.edition=? AND (qq.article_id IS NULL OR EXISTS (SELECT 1 FROM articles a WHERE a.id=qq.article_id AND ${visible('a.', req.user)}))`, [edition]);
    res.set('Cache-Control', 'no-store');
    res.json({
      edition, latest: latest || edition, prev, next, today: istToday(), quiz: { count: Math.min(10, quiz.n), subjects: J(quiz.subjects, []).filter(Boolean) },
      articles: rows.map(card), uploads: await pendingUploads(req.user),
    });
  }));

  app.get('/api/articles/:slug', wrap(async (req, res) => {
    const a = await one(`SELECT * FROM articles WHERE slug=? AND ${visible('', req.user)}`, [req.params.slug]);
    if (!a) return res.status(404).json({ error: 'That report is not available.' });
    const ents = (await q('SELECT e.* FROM entities e JOIN entity_cites c ON c.entity_id=e.id WHERE c.article_id=?', [a.id])).map((e) => ({ ...e, points: J(e.points, []) }));
    const ml = J(a.mains_link);
    const mp = ml ? await one('SELECT * FROM mains_pyqs WHERE id=?', [ml.pyq_id]) : null;
    const order = await q(`SELECT slug, title, source, source_name, read_minutes FROM articles WHERE edition=? AND ${visible('', req.user)} ORDER BY ${EDITION_ORDER}`, [a.edition]);
    const i = order.findIndex((o) => o.slug === a.slug);
    const tagSlugs = J(a.syllabus_tags, []);
    const tags = syllabusTags().filter((t) => tagSlugs.includes(t.slug));
    const u = req.user;
    const mine = u ? {
      bookmarked: Boolean(await one('SELECT 1 AS x FROM bookmarks WHERE user_id=? AND article_id=?', [u.id, a.id])),
      highlights: await q('SELECT * FROM highlights WHERE user_id=? AND article_id=? ORDER BY id', [u.id, a.id]),
      notes: await q('SELECT * FROM notes WHERE user_id=? AND article_id=? ORDER BY id', [u.id, a.id]),
    } : { bookmarked: false, highlights: [], notes: [] };
    const quiz = (await q('SELECT id, question, options, subject FROM quiz_questions WHERE article_id=? ORDER BY id', [a.id]))
      .map((x) => ({ bank: 'quiz', id: x.id, question: x.question, options: J(x.options, []), subject: x.subject }));
    res.json({
      ...card(a), sourceUrl: a.source_url && !a.source_url.startsWith('sample:') && !a.source_url.startsWith('upload:') ? a.source_url : null,
      sourceHome: SOURCES[a.source]?.home, dateline: a.dateline, uploaded: !!a.upload_id,
      body: J(a.body, []), marks: J(a.marks, []), inShort: J(a.in_short, []), keywords: J(a.keywords, []),
      gsTopic: a.gs_topic, tags, entities: ents, mainsPyq: mp ? { ...mp, adds: ml.adds } : null,
      prelims: J(a.prelims, {}), mainsAngle: J(a.mains_angle, {}), quiz,
      prev: order[i - 1] || null, next: order[i + 1] || null, mine,
    });
  }));

  app.post('/api/articles/:slug/read', wrap(async (req, res) => {
    const a = await one('SELECT id FROM articles WHERE slug=?', [req.params.slug]);
    if (!a) return res.status(404).end();
    let fresh = true;
    if (req.user) fresh = (await run('INSERT INTO reads (user_id, article_id, day) VALUES (?,?,?) ON CONFLICT DO NOTHING', [req.user.id, a.id, istToday()])).rowCount > 0;
    if (fresh) await run('UPDATE articles SET reads=reads+1 WHERE id=?', [a.id]);
    res.json({ ok: true });
  }));

  app.get('/api/facts/:date?', wrap(async (req, res) => {
    const V = visible('', req.user);
    const edition = req.params.date || (await one(`SELECT MAX(edition) AS e FROM articles WHERE ${V}`)).e;
    const rows = await q(`SELECT * FROM articles WHERE edition=? AND ${V} ORDER BY ${EDITION_ORDER}`, [edition]);
    res.json({ edition, reports: rows.map((a) => ({ ...card(a), inShort: J(a.in_short, []) })) });
  }));

  app.get('/api/search', wrap(async (req, res) => {
    const { q: text = '', source, gs, type, from, to } = req.query;
    const stats = await one(`SELECT COUNT(*)::int AS n, COUNT(DISTINCT edition)::int AS d, MIN(edition) AS f, MAX(edition) AS l FROM articles WHERE ${visible('', req.user)}`);
    const tsq = tsQuery(text);
    if (!tsq && !source && !gs) return res.json({ stats, results: [] });
    const where = [visible('a.', req.user)], args = [];
    if (tsq) { where.push("a.search @@ to_tsquery('english', ?)"); args.push(tsq); }
    if (source) { where.push('a.source=?'); args.push(source); }
    if (gs) { where.push('a.gs_paper=?'); args.push(gs); }
    if (type) { where.push('a.type=?'); args.push(type); }
    if (from) { where.push('a.edition>=?'); args.push(from); }
    if (to) { where.push('a.edition<=?'); args.push(to); }
    const rows = await q(`SELECT ${prefixed('a')} FROM articles a WHERE ${where.join(' AND ')} ORDER BY a.edition DESC, a.position LIMIT 200`, args);
    res.json({ stats, results: rows.map(card) });
  }));

  app.get('/api/top/:kind', wrap(async (req, res) => {
    const since = range(req.query.t || 'week');
    const dnm = req.params.kind === 'do-not-miss';
    const rows = await q(`SELECT ${CARD_COLS} FROM articles WHERE edition>=? AND ${visible('', req.user)} ${dnm ? 'AND do_not_miss=1' : ''}
      ORDER BY ${dnm ? 'edition DESC, reads DESC' : 'reads DESC'} LIMIT 50`, [since]);
    res.json(rows.map(card));
  }));

  app.get('/api/writers', wrap(async (req, res) => {
    const { source, sort = 'count' } = req.query;
    const ord = { count: 'n DESC', recent: 'latest DESC', name: 'author' }[sort] || 'n DESC';
    const rows = await q(`SELECT author, MIN(source) AS source, MIN(source_name) AS source_name, COUNT(*)::int AS n, MAX(edition) AS latest FROM articles
      WHERE ${visible('', req.user)} AND author IS NOT NULL AND author<>'' AND type IN ('editorial','explained','feature') ${source ? 'AND source=?' : ''}
      GROUP BY author ORDER BY ${ord}`, source ? [source] : []);
    res.json(rows.map((r) => ({ ...r, sourceName: srcName(r) })));
  }));
  app.get('/api/writers/:name', wrap(async (req, res) => {
    res.json((await q(`SELECT ${CARD_COLS} FROM articles WHERE author=? AND ${visible('', req.user)} ORDER BY edition DESC`, [req.params.name])).map(card));
  }));

  // case_law | key_data | committee | best_practice
  app.get('/api/entities/:kind', wrap(async (req, res) => {
    const { q: text, group, court } = req.query;
    const V = visible('a.', req.user);
    const where = ['e.kind=?', `EXISTS (SELECT 1 FROM entity_cites c JOIN articles a ON a.id=c.article_id WHERE c.entity_id=e.id AND ${V})`], args = [req.params.kind];
    if (text) { where.push('(e.name ILIKE ? OR e.points::text ILIKE ?)'); args.push(`%${text}%`, `%${text}%`); }
    if (group) { where.push('e.subject_group=?'); args.push(group); }
    if (court) { where.push('e.meta ILIKE ?'); args.push(`%${court}%`); }
    const rows = await q(`SELECT e.*,
        (SELECT COUNT(*)::int FROM entity_cites c JOIN articles a ON a.id=c.article_id WHERE c.entity_id=e.id AND ${V}) AS cites,
        (SELECT COALESCE(json_agg(json_build_object('slug', a.slug, 'title', a.title, 'source', a.source, 'source_name', a.source_name, 'edition', a.edition) ORDER BY a.edition DESC), '[]')
           FROM entity_cites c JOIN articles a ON a.id=c.article_id WHERE c.entity_id=e.id AND ${V}) AS reports
      FROM entities e WHERE ${where.join(' AND ')} ORDER BY cites DESC, e.name`, args);
    const facets = await q('SELECT subject_group AS g, MIN(gs_paper) AS p, COUNT(*)::int AS n FROM entities WHERE kind=? GROUP BY subject_group', [req.params.kind]);
    const total = (await one('SELECT COUNT(*)::int AS n FROM entities WHERE kind=?', [req.params.kind])).n;
    res.json({ total, facets, items: rows.map((e) => ({ ...e, points: J(e.points, []), reports: J(e.reports, []).map((r) => ({ ...r, sourceName: srcName(r) })) })) });
  }));

  app.get('/api/gs', wrap(async (_req, res) => {
    const m = Object.fromEntries((await q('SELECT gs_topic AS t, COUNT(*)::int AS n, MAX(edition) AS last FROM articles WHERE owner_id IS NULL GROUP BY gs_topic')).map((c) => [c.t, c]));
    const mq = Object.fromEntries((await q('SELECT topic_slug AS t, COUNT(*)::int AS n FROM mains_pyqs GROUP BY topic_slug')).map((r) => [r.t, r.n]));
    const topics = GS_TOPICS.map((t) => ({ ...t, points: m[t.slug]?.n || 0, last: m[t.slug]?.last || null, asked: mq[t.slug] || 0 }));
    const papers = Object.entries(GROUPS).map(([paper, groups]) => ({ paper, title: SYLLABUS[paper].title, themes: groups.map((g) => ({ theme: g, topics: topics.filter((t) => t.paper === paper && t.theme === g) })) }));
    const lately = [...topics].filter((t) => t.last).sort((a, b) => (b.last + b.points).localeCompare(a.last + a.points)).slice(0, 14);
    res.json({ papers, lately });
  }));

  app.get('/api/gs/:slug', wrap(async (req, res) => {
    const topic = GS_TOPICS.find((t) => t.slug === req.params.slug);
    if (!topic) return res.status(404).json({ error: 'No such topic.' });
    const asked = await q('SELECT * FROM mains_pyqs WHERE topic_slug=? ORDER BY year DESC', [topic.slug]);
    const arts = await q(`SELECT * FROM articles WHERE gs_topic=? AND ${visible('', req.user)} ORDER BY edition DESC LIMIT 120`, [topic.slug]);
    const points = arts.flatMap((a) => J(a.in_short, []).map((p) => ({ text: p, slug: a.slug, title: a.title, source: srcName(a), edition: a.edition, type: a.type })));
    const ids = arts.map((a) => a.id);
    const cite = ids.length ? (await q(`SELECT DISTINCT e.* FROM entities e JOIN entity_cites c ON c.entity_id=e.id WHERE c.article_id IN (${ids.map(() => '?').join(',')})`, ids)).map((e) => ({ ...e, points: J(e.points, []) })) : [];
    res.json({ topic, asked, points, cite });
  }));

  app.get('/api/syllabus', wrap(async (_req, res) => {
    const counts = Object.fromEntries((await q(`SELECT t.value AS tag, COUNT(*)::int AS n FROM articles a, jsonb_array_elements_text(a.syllabus_tags) AS t(value) WHERE a.owner_id IS NULL GROUP BY t.value`)).map((r) => [r.tag, r.n]));
    const tags = syllabusTags();
    res.json(Object.entries(SYLLABUS).map(([paper, p]) => ({
      paper, title: p.title,
      points: p.points.map((text, i) => ({ text, tags: tags.filter((t) => t.paper === paper && t.point === i).map((t) => ({ ...t, n: counts[t.slug] || 0 })) })),
    })));
  }));
  app.get('/api/syllabus/:tag', wrap(async (req, res) => {
    const tag = syllabusTags().find((t) => t.slug === req.params.tag);
    const rows = await q(`SELECT ${CARD_COLS} FROM articles a WHERE ${visible('a.', req.user)} AND a.syllabus_tags @> jsonb_build_array(?::text) ORDER BY edition DESC`, [req.params.tag]);
    res.json({ tag, reports: rows.map(card) });
  }));

  app.get('/api/ideas', wrap(async (req, res) => res.json(await q('SELECT id, kind, text, votes, status, created_at FROM ideas WHERE kind=? ORDER BY votes DESC, id DESC LIMIT 100', [req.query.kind || 'idea']))));
  app.post('/api/ideas', wrap(async (req, res) => {
    const { text, kind = 'idea' } = req.body || {};
    if (!text?.trim()) return res.status(400).json({ error: 'Write your idea or the problem first.' });
    const r = await one('INSERT INTO ideas (user_id, kind, text) VALUES (?,?,?) RETURNING id', [req.user?.id || null, kind === 'issue' ? 'issue' : 'idea', text.trim().slice(0, 2000)]);
    res.json({ id: r.id });
  }));
  app.post('/api/ideas/:id/vote', wrap(async (req, res) => { await run('UPDATE ideas SET votes=votes+1 WHERE id=?', [req.params.id]); res.json({ ok: true }); }));
}
