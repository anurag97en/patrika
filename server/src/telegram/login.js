// One-time login for the Telegram account mode:  npm run telegram:login
// Needs TELEGRAM_API_ID and TELEGRAM_API_HASH (create an app at https://my.telegram.org → API development tools).
// Saves the session to data/telegram.session (or print it with --print and put it in TELEGRAM_SESSION).
import fs from 'node:fs';
import input from 'input';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { SESSION_FILE } from './client.js';

const apiId = Number(process.env.TELEGRAM_API_ID || 0);
const apiHash = process.env.TELEGRAM_API_HASH || '';
if (!apiId || !apiHash) {
  console.error('Set TELEGRAM_API_ID and TELEGRAM_API_HASH in .env (or your shell) first (from https://my.telegram.org).');
  process.exit(1);
}
const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 3 });
await client.start({
  phoneNumber: () => input.text('Phone number with country code (e.g. +9198…): '),
  password: () => input.password('Two-step verification password (if set): '),
  phoneCode: () => input.text('The code Telegram just sent you: '),
  onError: (e) => console.error(e.message),
});
const s = client.session.save();
if (process.argv.includes('--print')) console.log('\nTELEGRAM_SESSION=' + s);
else { fs.writeFileSync(SESSION_FILE, s, { mode: 0o600 }); console.log(`\nSaved to ${SESSION_FILE}. Keep it secret: it is a login to this Telegram account.`); }
await client.disconnect();
process.exit(0);
