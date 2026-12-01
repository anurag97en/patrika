import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { q, one, run, tx, J, secret } from './db.js';

let jwtKey = null;
const key = async () => (jwtKey ||= await secret('jwt'));

export const sign = async (u) => jwt.sign({ uid: u.id }, await key(), { expiresIn: '365d' });

// ADMIN_EMAILS lists the desk. If it is not set, the first account ever registered is the admin.
let firstUserId = null;
export async function isAdmin(u) {
  if (!u?.email || u.is_guest) return false;
  const list = (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  if (list.length) return list.includes(u.email);
  if (firstUserId == null) firstUserId = (await one('SELECT MIN(id) AS id FROM users WHERE is_guest=0'))?.id ?? null;
  return firstUserId === u.id;
}
export const publicUser = async (u) => u && ({ id: u.id, email: u.email, name: u.name, isGuest: !!u.is_guest, plan: u.plan, isAdmin: await isAdmin(u), prefs: J(u.prefs, {}) });

/** Attaches req.user if a valid token is present. */
export async function authOptional(req, _res, next) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (tok) {
    try {
      const { uid } = jwt.verify(tok, await key());
      req.user = await one('SELECT * FROM users WHERE id=?', [uid]);
    } catch { /* invalid or expired: treat as anonymous */ }
  }
  next();
}
export function authRequired(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Your session has expired. Reload the page to continue.' });
  next();
}
export async function adminRequired(req, res, next) {
  if (!(await isAdmin(req.user))) return res.status(403).json({ error: 'Only the desk (admin accounts) can do this.' });
  next();
}

/** Move a guest's data into a real account (used on sign-in). */
async function mergeGuest(guestId, userId) {
  if (!guestId || guestId === userId) return;
  await tx(async (t) => {
    const keyed = [['bookmarks', 'article_id'], ['reads', 'article_id'], ['pyq_progress', 'pyq_id'], ['group_members', 'group_id']];
    for (const [tbl, col] of keyed) {
      await t.run(`UPDATE ${tbl} SET user_id=? WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM ${tbl} x WHERE x.user_id=? AND x.${col}=${tbl}.${col})`, [userId, guestId, userId]);
    }
    for (const tbl of ['highlights', 'notes', 'attempts', 'answers', 'uploads']) await t.run(`UPDATE ${tbl} SET user_id=? WHERE user_id=?`, [userId, guestId]);
    await t.run('UPDATE telegram_channels SET owner_id=? WHERE owner_id=? AND handle NOT IN (SELECT handle FROM telegram_channels WHERE owner_id=?)', [userId, guestId, userId]);
    await t.run('UPDATE articles SET owner_id=? WHERE owner_id=?', [userId, guestId]);
    await t.run('DELETE FROM users WHERE id=? AND is_guest=1', [guestId]);
  });
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function routes(app) {
  app.post('/api/auth/guest', wrap(async (_req, res) => {
    const u = await one('INSERT INTO users (is_guest) VALUES (1) RETURNING *');
    res.json({ token: await sign(u), user: await publicUser(u) });
  }));

  app.get('/api/auth/me', wrap(async (req, res) => res.json({ user: await publicUser(req.user) })));

  app.post('/api/auth/register', wrap(async (req, res) => {
    const { email, password, name } = req.body || {};
    if (!email || !password || password.length < 6) return res.status(400).json({ error: 'Enter an email and a password of at least 6 characters.' });
    const em = String(email).toLowerCase().trim();
    if (await one('SELECT 1 AS x FROM users WHERE email=?', [em])) return res.status(409).json({ error: 'That email already has an account. Sign in instead.' });
    const hash = bcrypt.hashSync(password, 10);
    let u;
    if (req.user?.is_guest) u = await one('UPDATE users SET email=?, name=?, pass_hash=?, is_guest=0 WHERE id=? RETURNING *', [em, name || em.split('@')[0], hash, req.user.id]);
    else u = await one('INSERT INTO users (email, name, pass_hash, is_guest) VALUES (?,?,?,0) RETURNING *', [em, name || em.split('@')[0], hash]);
    res.json({ token: await sign(u), user: await publicUser(u) });
  }));

  app.post('/api/auth/login', wrap(async (req, res) => {
    const { email, password } = req.body || {};
    const u = await one('SELECT * FROM users WHERE email=?', [String(email || '').toLowerCase().trim()]);
    if (!u || !bcrypt.compareSync(password || '', u.pass_hash || '')) return res.status(401).json({ error: 'That email and password do not match.' });
    if (req.user?.is_guest) await mergeGuest(req.user.id, u.id);
    res.json({ token: await sign(u), user: await publicUser(u) });
  }));

  app.patch('/api/auth/prefs', authRequired, wrap(async (req, res) => {
    const prefs = { ...J(req.user.prefs, {}), ...(req.body || {}) };
    await run('UPDATE users SET prefs=? WHERE id=?', [prefs, req.user.id]);
    res.json({ prefs });
  }));
}
export { wrap, q };
