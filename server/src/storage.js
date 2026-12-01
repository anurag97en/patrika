// File storage: Netlify Blobs on Netlify, a folder under DATA_DIR elsewhere.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, onNetlify } from './db.js';

const STORE = 'patrika-files';
const local = (key) => path.join(DATA_DIR, 'blobs', key.replace(/\.\./g, ''));

async function blobs() {
  if (!onNetlify()) return null;
  const { getStore } = await import('@netlify/blobs');
  return getStore(STORE);
}

export async function putFile(key, buf, meta = {}) {
  const s = await blobs();
  if (s) {
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    await s.set(key, ab, { metadata: meta });
    return;
  }
  const p = local(key);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, buf);
  fs.writeFileSync(`${p}.meta.json`, JSON.stringify(meta));
}

export async function getFile(key) {
  const s = await blobs();
  if (s) {
    const r = await s.getWithMetadata(key, { type: 'arrayBuffer' });
    return r ? { data: Buffer.from(r.data), meta: r.metadata || {} } : null;
  }
  const p = local(key);
  if (!fs.existsSync(p)) return null;
  return { data: fs.readFileSync(p), meta: JSON.parse(fs.readFileSync(`${p}.meta.json`, 'utf8') || '{}') };
}

export async function listFiles(prefix) {
  const s = await blobs();
  if (s) return (await s.list({ prefix })).blobs.map((b) => b.key).sort();
  const dir = path.dirname(local(prefix + 'x'));
  if (!fs.existsSync(dir)) return [];
  const base = prefix.slice(0, prefix.lastIndexOf('/') + 1);
  return fs.readdirSync(dir).filter((f) => !f.endsWith('.meta.json')).map((f) => base + f).filter((k) => k.startsWith(prefix)).sort();
}

export async function deletePrefix(prefix) {
  const s = await blobs();
  if (s) { for (const k of await listFiles(prefix)) await s.delete(k); return; }
  const dir = path.dirname(local(prefix + 'x'));
  if (fs.existsSync(dir) && prefix.endsWith('/')) fs.rmSync(dir, { recursive: true, force: true });
}
