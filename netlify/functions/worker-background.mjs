// Background function: long jobs (news run, reading uploads, AI marking, Telegram). Up to 15 minutes.
// Called by server/src/jobs.js with a secret key; the caller gets 202 at once.
import { ready } from '../../server/src/db.js';
import { runJob, checkWorkerKey, JOB_BUDGET_MS } from '../../server/src/jobs.js';

export default async (req, context) => {
  process.env.URL ||= context?.site?.url;
  await ready();
  if (!(await checkWorkerKey(req.headers.get('x-worker-key')))) { console.warn('worker: bad key'); return; }
  const job = await req.json().catch(() => ({}));
  const started = Date.now();
  try { await runJob(job, { deadline: started + JOB_BUDGET_MS }); } catch (e) { console.error('job failed', job.type, e); }
  console.log(`job ${job.type} finished in ${Math.round((Date.now() - started) / 1000)}s`);
};

export const config = { background: true };
