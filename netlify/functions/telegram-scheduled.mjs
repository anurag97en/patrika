// Every 30 minutes: check the Telegram channels people have added (in the background function).
import { ready, one } from '../../server/src/db.js';
import { dispatch } from '../../server/src/jobs.js';

export default async (_req, context) => {
  process.env.URL ||= context?.site?.url;
  if (process.env.TELEGRAM_CRON === 'off') return;
  await ready();
  if ((await one('SELECT COUNT(*)::int AS n FROM telegram_channels WHERE enabled=1')).n) await dispatch({ type: 'telegram' });
};

export const config = { schedule: '*/30 * * * *' };
