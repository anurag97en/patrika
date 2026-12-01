// Long work (news run, reading uploads, AI marking, Telegram) runs outside the request.
// On Netlify: a POST to the background function (up to 15 minutes; jobs stop taking new work after ~12
// and re-queue themselves). Locally: the same job runs in this process.
import { secret, onNetlify } from './db.js';

let baseUrl = process.env.URL || null;
/** Remember the site's address from an incoming request when URL is not in the environment. */
export const noteBaseUrl = (req) => {
  if (baseUrl || !req) return;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) baseUrl = `${req.headers['x-forwarded-proto'] || 'https'}://${host}`;
};

export const JOB_BUDGET_MS = Number(process.env.JOB_BUDGET_MS || 12 * 60 * 1000);

export async function dispatch(job) {
  if (onNetlify()) {
    const url = `${process.env.URL || baseUrl}/.netlify/functions/worker-background`;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-worker-key': await secret('worker') }, body: JSON.stringify(job) });
      if (r.status >= 400) console.warn('job dispatch answered', r.status, job.type);
    } catch (e) { console.warn('job dispatch failed', job.type, e.message); }
    return;
  }
  setTimeout(() => runJob(job, { deadline: Date.now() + JOB_BUDGET_MS }).catch((e) => console.error('job failed', job.type, e)), 0);
}

export const checkWorkerKey = async (k) => Boolean(k) && k === (await secret('worker'));

export async function runJob(job, { deadline = Date.now() + JOB_BUDGET_MS } = {}) {
  const opts = { deadline };
  switch (job.type) {
    case 'ingest':
    case 'ingest-continue': return (await import('./ingest/run.js')).ingestJob(job, opts);
    case 'upload-read': return (await import('./upload/jobs.js')).readUploadJob(job, opts);
    case 'upload-publish': return (await import('./upload/jobs.js')).publishUploadJob(job, opts);
    case 'telegram': return (await import('./telegram/ingest.js')).telegramJob(job, opts);
    case 'answer': return (await import('./exam/answer-job.js')).answerJob(job, opts);
    default: console.warn('unknown job', job.type);
  }
}
