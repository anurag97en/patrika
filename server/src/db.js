// Async Postgres access for every environment:
//   on Netlify          → Netlify Database (@netlify/database), schema applied by the deploy from netlify/database/migrations
//   DATABASE_URL is set → any Postgres (node-postgres), migrations applied here at start
//   otherwise           → an embedded Postgres (PGlite) in DATA_DIR for local development and tests
// SQL is written with ? placeholders; they are turned into $1, $2 … before running.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Inside a bundled Netlify function import.meta may be empty; the root is then only used for local paths.
const here = (() => { try { return path.dirname(fileURLToPath(import.meta.url)); } catch { return path.join(process.cwd(), 'server', 'src'); } })();
export const ROOT = path.join(here, '..', '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'server', 'data');
const MIGRATIONS = path.join(ROOT, 'netlify', 'database', 'migrations');

// Inside a Netlify Function the global `Netlify` exists; NETLIFY_DB_URL is also set in builds and functions.
export const onNetlify = () => Boolean(globalThis.Netlify || process.env.NETLIFY_DB_URL || process.env.AWS_LAMBDA_FUNCTION_NAME);

let backend = null;   // { query(text, params) -> {rows,rowCount}, transaction(fn), kind }
let readyP = null;

function toPg(sql) {
  let n = 0, out = '', inStr = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") inStr = !inStr;
    if (c === '?' && !inStr) { out += `$${++n}`; continue; }
    out += c;
  }
  return out;
}
const norm = (params) => params.map((p) => (p === undefined ? null : p instanceof Date ? p.toISOString() : (p !== null && typeof p === 'object' && !Buffer.isBuffer(p)) ? JSON.stringify(p) : p));

function pgBackend(pool, kind) {
  pool.on?.('error', (e) => console.warn('db pool error:', e.message));
  const wrap = (c) => ({ query: async (t, p = []) => { const r = await c.query(t, p); return { rows: r.rows, rowCount: r.rowCount }; } });
  return {
    kind,
    query: (t, p) => wrap(pool).query(t, p),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap(client));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
    exec: (t) => pool.query(t),
  };
}

function pgliteBackend(db) {
  const wrap = (c) => ({ query: async (t, p = []) => { const r = await c.query(t, p); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } });
  return {
    kind: 'pglite',
    query: (t, p) => wrap(db).query(t, p),
    transaction: (fn) => db.transaction((tx) => fn(wrap(tx))),
    exec: (t) => db.exec(t),
  };
}

async function migrateLocally(b) {
  await b.exec('CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())');
  const done = new Set((await b.query('SELECT name FROM _local_migrations')).rows.map((r) => r.name));
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    await b.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'));
    await b.query('INSERT INTO _local_migrations (name) VALUES ($1)', [f]);
    console.log('applied migration', f);
  }
}

async function connect() {
  if (onNetlify() && !process.env.DATABASE_URL) {
    const { getDatabase } = await import('@netlify/database');
    backend = pgBackend(getDatabase().pool, 'netlify');           // schema comes from the deploy's migrations
  } else if (process.env.DATABASE_URL) {
    const pg = (await import('pg')).default;
    backend = pgBackend(new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 }), 'postgres');
    await migrateLocally(backend);
  } else {
    const PGLITE = '@electric-sql/pglite'; // a variable keeps the bundler from packing it into functions
    const { PGlite } = await import(PGLITE);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new PGlite(path.join(DATA_DIR, 'pglite'));
    await db.waitReady;
    backend = pgliteBackend(db);
    await migrateLocally(backend);
  }
  const { seedIfEmpty } = await import('./seed.js');
  await seedIfEmpty();
}

/** Resolve once per process (one cold start on Netlify). */
export function ready() {
  if (!readyP) readyP = connect().catch((e) => { readyP = null; throw e; });
  return readyP;
}

export async function q(sql, params = []) { await ready(); return (await backend.query(toPg(sql), norm(params))).rows; }
export async function one(sql, params = []) { return (await q(sql, params))[0] || null; }
export async function run(sql, params = []) { await ready(); return backend.query(toPg(sql), norm(params)); }
/** Run fn(t) inside one transaction; t has q / one / run like the module-level helpers. */
export async function tx(fn) {
  await ready();
  return backend.transaction(async (c) => {
    const t = {
      q: async (s, p = []) => (await c.query(toPg(s), norm(p))).rows,
      one: async (s, p = []) => (await c.query(toPg(s), norm(p))).rows[0] || null,
      run: (s, p = []) => c.query(toPg(s), norm(p)),
    };
    return fn(t);
  });
}
/** For the seed only (it runs inside ready()): same as tx/q but without waiting for ready(). */
export async function rawQ(sql, params = []) { return (await backend.query(toPg(sql), norm(params))).rows; }
export async function rawTx(fn) {
  return backend.transaction(async (c) => fn({
    q: async (s, p = []) => (await c.query(toPg(s), norm(p))).rows,
    one: async (s, p = []) => (await c.query(toPg(s), norm(p))).rows[0] || null,
    run: (s, p = []) => c.query(toPg(s), norm(p)),
  }));
}

/** Parse JSON columns that may arrive parsed (jsonb) or as text. */
export const J = (s, d = null) => {
  if (s == null) return d;
  if (typeof s !== 'string') return s;
  try { return JSON.parse(s); } catch { return d; }
};

export function istToday(d = new Date()) {
  return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

/** SQL fragment: rows of articles visible to this user (public, or their own uploads). */
export const visible = (alias = '', user) => `(${alias}owner_id IS NULL${user ? ` OR ${alias}owner_id=${Number(user.id)}` : ''})`;

/** A stable random secret kept in the database (no files on serverless). */
export async function secret(key) {
  if (key === 'jwt' && process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const row = await one('SELECT value FROM settings WHERE key=?', [key]);
  if (row) return row.value;
  await run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', [key, crypto.randomBytes(32).toString('hex')]);
  return (await one('SELECT value FROM settings WHERE key=?', [key])).value;
}
