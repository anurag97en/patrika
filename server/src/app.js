// The whole API as one Express app. Netlify wraps it in a function (netlify/functions/api.mjs);
// locally src/local.js serves it with the built web app.
import express from 'express';
import cors from 'cors';
import { q, one, run } from './db.js';
import { authOptional, adminRequired, wrap, routes as authRoutes } from './auth.js';
import { routes as contentRoutes } from './routes/content.js';
import { routes as userRoutes } from './routes/user.js';
import { routes as quizRoutes } from './routes/quiz.js';
import { routes as uploadRoutes } from './routes/uploads.js';
import { routes as telegramRoutes } from './routes/telegram.js';
import { routes as examRoutes } from './routes/exam.js';
import { routes as roomRoutes } from './routes/rooms.js';
import { dispatch, noteBaseUrl } from './jobs.js';
import { llmEnabled } from './ingest/enrich.js';
import { llmVisionAvailable } from './upload/vision.js';
import { canReadHandwriting } from './exam/evaluate.js';
import { clientStatus } from './telegram/client.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(cors());
  app.use(express.json({ limit: '8mb' }));
  app.use((req, _res, next) => { noteBaseUrl(req); next(); });
  app.use(authOptional);

  authRoutes(app);
  contentRoutes(app);
  userRoutes(app);
  quizRoutes(app);
  uploadRoutes(app);
  telegramRoutes(app);
  examRoutes(app);
  roomRoutes(app);

  // What this deployment can do, so the web app shows the right options.
  app.get('/api/config', (_req, res) => res.json({
    ai: llmEnabled(), aiVision: llmVisionAvailable(), handwriting: canReadHandwriting(), telegramClient: clientStatus(),
    host: process.env.NETLIFY ? 'netlify' : 'local', maxRequestMb: 5,
  }));
  app.get('/api/health', wrap(async (_req, res) => res.json({ ok: true, articles: (await one('SELECT COUNT(*)::int AS n FROM articles')).n })));

  // ---- Desk (admin)
  app.get('/api/admin/status', adminRequired, wrap(async (_req, res) => {
    const log = await q('SELECT * FROM ingest_log ORDER BY id DESC LIMIT 20');
    const queue = await q('SELECT edition, status, COUNT(*)::int AS n FROM ingest_queue GROUP BY edition, status ORDER BY edition DESC, status LIMIT 60');
    const counts = await one(`SELECT (SELECT COUNT(*)::int FROM articles WHERE owner_id IS NULL) AS public_reports,
      (SELECT COUNT(*)::int FROM articles WHERE source_url LIKE 'sample:%') AS samples,
      (SELECT COUNT(*)::int FROM users WHERE is_guest=0) AS accounts, (SELECT COUNT(*)::int FROM users) AS visitors,
      (SELECT COUNT(*)::int FROM telegram_channels WHERE enabled=1) AS channels, (SELECT MAX(edition) FROM articles WHERE owner_id IS NULL) AS latest`);
    res.json({ log, queue, counts, ai: llmEnabled() });
  }));
  app.post('/api/admin/ingest', adminRequired, wrap(async (req, res) => {
    const edition = /^\d{4}-\d{2}-\d{2}$/.test(req.body?.edition || '') ? req.body.edition : undefined;
    await dispatch({ type: 'ingest', edition, sinceHours: Number(req.body?.sinceHours) || 30 });
    res.json({ started: true });
  }));
  app.post('/api/admin/telegram', adminRequired, wrap(async (_req, res) => { await dispatch({ type: 'telegram' }); res.json({ started: true }); }));
  app.post('/api/admin/clear-samples', adminRequired, wrap(async (_req, res) => {
    const r = await run("DELETE FROM articles WHERE source_url LIKE 'sample:%'");
    await run("DELETE FROM entities e WHERE NOT EXISTS (SELECT 1 FROM entity_cites c WHERE c.entity_id=e.id)");
    res.json({ removed: r.rowCount });
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'There is no such page in the API.' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large to send in one go. Try smaller photos or fewer pages.' });
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Something went wrong on the server. Try again in a moment.' });
  });
  return app;
}
