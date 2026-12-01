// Seeds the taxonomy, sample question banks and (unless SEED_SAMPLES=false) the sample reports.
// Runs automatically on the first start against an empty database; `npm run seed -- --reset` rebuilds it locally.
import { rawTx, istToday } from './db.js';
import { GS_TOPICS, SUBJECTS, tagsFor } from './taxonomy.js';
import { SAMPLE_REPORTS, SAMPLE_PYQS, SAMPLE_MAINS, SAMPLE_EXAM } from './seed-data.js';
import { examAngles } from './ingest/enrich.js';
import { saveReport } from './ingest/pipeline.js';

export async function seedIfEmpty({ force = false } = {}) {
  return rawTx(async (t) => {
    await t.q('SELECT pg_advisory_xact_lock(4242)');          // one seeder at a time across cold starts
    const has = (await t.one('SELECT COUNT(*)::int AS n FROM gs_topics')).n;
    if (has && !force) return false;

    for (const g of GS_TOPICS) {
      await t.run('INSERT INTO gs_topics (slug, paper, theme, name) VALUES (?,?,?,?) ON CONFLICT (slug) DO UPDATE SET paper=EXCLUDED.paper, theme=EXCLUDED.theme, name=EXCLUDED.name', [g.slug, g.paper, g.theme, g.name]);
    }
    if (!(await t.one('SELECT COUNT(*)::int AS n FROM mains_pyqs')).n) {
      for (const m of SAMPLE_MAINS) await t.run('INSERT INTO mains_pyqs (year, paper, topic_slug, question, marks, sample) VALUES (?,?,?,?,?,?)', [m.year, m.paper, m.topic, m.question, m.marks, m.sample]);
    }
    if (!(await t.one('SELECT COUNT(*)::int AS n FROM pyqs')).n) {
      for (const p of SAMPLE_PYQS) await t.run('INSERT INTO pyqs (year, subject, topic, qtype, question, options, answer, explanation, sample) VALUES (?,?,?,?,?,?,?,?,?)', [p.year, p.subject, p.topic, p.qtype, p.question, p.options, p.answer, p.explanation, p.sample]);
    }
    if (process.env.SEED_SAMPLES !== 'false' && !(await t.one("SELECT COUNT(*)::int AS n FROM articles WHERE enriched_by='seed'")).n) {
      let i = 0;
      for (const r of SAMPLE_REPORTS) {
        const edition = istToday(new Date(Date.now() - r.day * 864e5));
        const s = SUBJECTS[r.subject];
        const words = r.paragraphs.join(' ').split(/\s+/).length;
        const e = {
          type: r.type, short_title: r.short_title, kicker: r.kicker, summary: r.summary, subject: r.subject, gs_paper: s.paper, gs_topic: s.topic,
          syllabus_tags: tagsFor(r.subject, r.title + ' ' + r.paragraphs.join(' ')), mains: !!r.mains, in_short: r.in_short, marks: r.marks, keywords: r.keywords,
          case_laws: r.case_laws || [], key_data: r.key_data || [], committees: r.committees || [], best_practices: r.best_practices || [], quiz: r.quiz || [],
          read_minutes: Math.max(1, Math.round(words / 120)), enriched_by: 'seed', relevance: r.doNotMiss ? 8 : 6,
          ...examAngles({ title: r.title, paragraphs: r.paragraphs, type: r.type, subject: r.subject, keywords: r.keywords, summary: r.summary, given: SAMPLE_EXAM[r.short_title] || {} }),
        };
        const raw = { source: r.source, url: `sample://${i}`, title: r.title, paragraphs: r.paragraphs, author: r.author, dateline: 'Sample report', page: r.page };
        await saveReport(t, raw, e, { edition, position: i, reads: 5 + ((i * 37) % 55), doNotMiss: r.doNotMiss });
        i++;
      }
    }
    return true;
  });
}

