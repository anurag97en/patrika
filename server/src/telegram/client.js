// Telegram account mode (MTProto, via GramJS). Reads private channels the account has joined,
// and downloads PDFs and full-size photos. Needs TELEGRAM_API_ID, TELEGRAM_API_HASH (from my.telegram.org)
// and a session string made once with `npm run telegram:login`.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../db.js';

export const SESSION_FILE = path.join(DATA_DIR, 'telegram.session');
const apiId = Number(process.env.TELEGRAM_API_ID || 0);
const apiHash = process.env.TELEGRAM_API_HASH || '';
const session = () => process.env.TELEGRAM_SESSION || (fs.existsSync(SESSION_FILE) ? fs.readFileSync(SESSION_FILE, 'utf8').trim() : '');

export const clientConfigured = () => Boolean(apiId && apiHash && session());
export const clientStatus = () => ({ apiKeys: Boolean(apiId && apiHash), session: Boolean(session()) });

let clientP = null;
async function getClient() {
  if (!clientConfigured()) throw new Error('Telegram account mode is not set up: add TELEGRAM_API_ID and TELEGRAM_API_HASH, then run npm run telegram:login.');
  if (!clientP) {
    clientP = (async () => {
      const { TelegramClient, Logger } = await import('telegram');
      const { StringSession } = await import('telegram/sessions/index.js');
      const c = new TelegramClient(new StringSession(session()), apiId, apiHash, { connectionRetries: 3, baseLogger: new Logger('error') });
      await c.connect();
      if (!(await c.checkAuthorization())) throw new Error('The Telegram session has expired. Run npm run telegram:login again.');
      return c;
    })().catch((e) => { clientP = null; throw e; });
  }
  return clientP;
}

const MAX_MB = Number(process.env.TELEGRAM_MAX_FILE_MB || (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME ? 40 : 150));

/** Same shape as fetchChannelWeb: messages newer than sinceId, oldest first, with downloadable files. */
export async function fetchChannelClient(handle, sinceId = 0, { limit = 60 } = {}) {
  const { Api } = await import('telegram');
  const c = await getClient();
  const entity = await c.getEntity(handle);
  const list = await c.getMessages(entity, { limit, minId: sinceId });
  const messages = list.filter((m) => m && m.id > sinceId).sort((a, b) => a.id - b.id).map((m) => {
    const text = m.message || '';
    const links = [];
    for (const e of m.entities || []) {
      if (e instanceof Api.MessageEntityTextUrl) links.push(e.url);
      else if (e instanceof Api.MessageEntityUrl) links.push(text.substr(e.offset, e.length));
    }
    const files = [];
    if (m.photo) files.push({ kind: 'photo', name: `${handle}-${m.id}.jpg`, download: () => c.downloadMedia(m, {}) });
    const d = m.document;
    if (d) {
      const fname = d.attributes?.find((a) => a.fileName)?.fileName || `${handle}-${m.id}`;
      const mb = Number(d.size) / 1048576;
      const isPdf = d.mimeType === 'application/pdf' || /\.pdf$/i.test(fname);
      const isImg = /^image\//.test(d.mimeType || '');
      if ((isPdf || isImg) && mb <= MAX_MB) files.push({ kind: isPdf ? 'pdf' : 'photo', name: fname, size: `${mb.toFixed(1)} MB`, download: () => c.downloadMedia(m, {}) });
      else if (isPdf) files.push({ kind: 'pdf', name: fname, size: `${mb.toFixed(1)} MB`, tooBig: true });
    }
    return { id: m.id, groupedId: m.groupedId ? String(m.groupedId) : null, date: new Date(m.date * 1000), text, links: [...new Set(links.filter((l) => /^https?:\/\//.test(l)))], files, url: `https://t.me/${handle}/${m.id}`, docs: [] };
  });
  return { title: entity.title || handle, messages };
}
