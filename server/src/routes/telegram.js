import { q, one, run, J } from '../db.js';
import { authRequired, isAdmin, wrap } from '../auth.js';
import { normaliseHandle, fetchChannelWeb } from '../telegram/web.js';
import { clientStatus } from '../telegram/client.js';
import { dispatch } from '../jobs.js';

const TAKE = ['text', 'links', 'photos', 'pdfs'];
const view = (c) => ({
  id: c.id, handle: c.handle, title: c.title, mode: c.mode, take: J(c.take, []), paperName: c.paper_name, autoPublish: !!c.auto_publish,
  visibility: c.visibility, minWords: c.min_words, enabled: !!c.enabled, lastId: c.last_id, lastChecked: c.last_checked, lastError: c.last_error, added: c.added,
  running: Boolean(c.running_since && Date.now() - new Date(c.running_since).getTime() < 20 * 60e3),
});
const mine = (req) => one('SELECT * FROM telegram_channels WHERE id=? AND owner_id=?', [Number(req.params.id) || 0, req.user.id]);
const byId = (id) => one('SELECT * FROM telegram_channels WHERE id=?', [id]);

async function clean(req, body) {
  const out = {};
  if ('mode' in body) out.mode = body.mode === 'client' ? 'client' : 'web';
  if ('take' in body) out.take = (body.take || []).filter((t) => TAKE.includes(t));
  if ('paperName' in body) out.paper_name = String(body.paperName || '').trim().slice(0, 80) || null;
  if ('autoPublish' in body) out.auto_publish = body.autoPublish ? 1 : 0;
  if ('visibility' in body) out.visibility = body.visibility === 'public' && await isAdmin(req.user) ? 'public' : 'private';
  if ('minWords' in body) out.min_words = Math.max(30, Math.min(2000, Number(body.minWords) || 120));
  if ('enabled' in body) out.enabled = body.enabled ? 1 : 0;
  return out;
}

export function routes(app) {
  app.get('/api/telegram/status', authRequired, wrap(async (req, res) => res.json({ web: true, client: clientStatus(), isAdmin: await isAdmin(req.user) })));

  app.get('/api/telegram/channels', authRequired, wrap(async (req, res) => {
    res.json((await q('SELECT * FROM telegram_channels WHERE owner_id=? ORDER BY id DESC', [req.user.id])).map(view));
  }));

  // Look before adding: the channel's name and its latest posts, nothing saved.
  app.post('/api/telegram/preview', authRequired, wrap(async (req, res) => {
    const handle = normaliseHandle(req.body?.handle);
    if (!handle) return res.status(400).json({ error: 'Give the channel as @name or a t.me link.' });
    try {
      const r = req.body.mode === 'client'
        ? await (await import('../telegram/client.js')).fetchChannelClient(handle, 0, { limit: 8 })
        : await fetchChannelWeb(handle, 0, { maxPages: 1 });
      res.json({ handle, title: r.title, posts: r.messages.slice(-8).reverse().map((m) => ({ id: m.id, date: m.date, text: m.text.slice(0, 280), links: m.links.length, files: (m.files || []).map((f) => f.kind).concat((m.docs || []).map(() => 'pdf')) })) });
    } catch (e) { res.status(400).json({ error: e.message }); }
  }));

  app.post('/api/telegram/channels', authRequired, wrap(async (req, res) => {
    const handle = normaliseHandle(req.body?.handle);
    if (!handle) return res.status(400).json({ error: 'Give the channel as @name or a t.me link.' });
    if (await one('SELECT 1 AS x FROM telegram_channels WHERE owner_id=? AND handle=?', [req.user.id, handle])) return res.status(409).json({ error: 'You have already added that channel.' });
    const c = { mode: 'web', take: TAKE, paper_name: null, auto_publish: 0, visibility: 'private', min_words: 120, enabled: 1, ...(await clean(req, req.body)) };
    const row = await one('INSERT INTO telegram_channels (owner_id, handle, title, mode, take, paper_name, auto_publish, visibility, min_words, enabled) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING *',
      [req.user.id, handle, req.body.title || null, c.mode, c.take, c.paper_name, c.auto_publish, c.visibility, c.min_words, c.enabled]);
    res.json(view(row));
  }));

  app.patch('/api/telegram/channels/:id', authRequired, wrap(async (req, res) => {
    const c = await mine(req); if (!c) return res.status(404).end();
    const patch = await clean(req, req.body || {});
    if (req.body?.resetFrom != null) patch.last_id = Math.max(0, Number(req.body.resetFrom) || 0);
    const keys = Object.keys(patch);
    if (keys.length) await run(`UPDATE telegram_channels SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`, [...keys.map((k) => patch[k]), c.id]);
    res.json(view(await byId(c.id)));
  }));

  app.delete('/api/telegram/channels/:id', authRequired, wrap(async (req, res) => {
    const c = await mine(req); if (!c) return res.status(404).end();
    await run('DELETE FROM telegram_channels WHERE id=?', [c.id]);
    res.json({ ok: true });
  }));

  // Starts a check in the background; the page polls the channel and its log.
  app.post('/api/telegram/channels/:id/run', authRequired, wrap(async (req, res) => {
    const c = await mine(req); if (!c) return res.status(404).end();
    if (view(c).running) return res.json({ started: false, channel: view(c) });
    await dispatch({ type: 'telegram', channelId: c.id });
    res.json({ started: true, channel: view(await byId(c.id)) });
  }));

  app.get('/api/telegram/items', authRequired, wrap(async (req, res) => {
    const ch = Number(req.query.channel) || 0;
    res.json(await q(`SELECT i.*, c.handle FROM telegram_items i JOIN telegram_channels c ON c.id=i.channel_id
      WHERE c.owner_id=? ${ch ? 'AND c.id=?' : ''} ORDER BY i.id DESC LIMIT 150`, ch ? [req.user.id, ch] : [req.user.id]));
  }));
}
