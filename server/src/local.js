// Local server: API + built web app on one port, with the morning news run and Telegram checks on timers.
//   npm start            (after npm run build)
//   npm run dev          (API with reload, plus the Vite dev server on :5173)
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { ready, ROOT, run } from './db.js';
import { dispatch } from './jobs.js';

await ready();
// uploads and answers that were mid-way when the server stopped
await run("UPDATE uploads SET status='error', error='Interrupted by a restart. Try again.' WHERE status IN ('queued','parsing','publishing')");
await run("UPDATE answers SET status='error', error='Interrupted by a restart. Try again.' WHERE status IN ('queued','reading','marking')");

const app = createApp();
const dist = path.join(ROOT, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = Number(process.env.PORT || 8787);
app.listen(PORT, () => console.log(`Patrika on http://localhost:${PORT}`));

// The same times as netlify.toml: 05:45 and 09:45 IST for news, every 30 minutes for Telegram.
const istHM = () => { const d = new Date(Date.now() + 330 * 60e3); return [d.getUTCHours(), d.getUTCMinutes()]; };
if (process.env.INGEST_CRON !== 'off') {
  setInterval(() => { const [h, m] = istHM(); if ((h === 5 || h === 9) && m === 45) dispatch({ type: 'ingest' }); }, 60e3);
}
if (process.env.TELEGRAM_CRON !== 'off') {
  setInterval(() => { const [, m] = istHM(); if (m % 30 === 0) dispatch({ type: 'telegram' }); }, 60e3);
}
