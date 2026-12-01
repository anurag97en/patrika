// The morning news run: 05:45 and 09:45 IST = 00:15 and 04:15 UTC (India has no daylight saving).
// Starts the run in the background function and returns at once (scheduled functions stop at 30s).
import { ready } from '../../server/src/db.js';
import { dispatch } from '../../server/src/jobs.js';

export default async (_req, context) => {
  process.env.URL ||= context?.site?.url;
  if (process.env.INGEST_CRON === 'off') return;
  await ready();
  await dispatch({ type: 'ingest' });
};

export const config = { schedule: '15 0,4 * * *' };
