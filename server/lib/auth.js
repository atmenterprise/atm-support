import { db } from '../db/index.js';

/*
 * Identity seam. Authentication is not implemented yet: nobody can sign in, so
 * currentUser() returns null and every signed-in feature answers 401.
 *
 * When authentication is added, resolve the user from the request here (a
 * session cookie or a token from the identity provider) and keep the return
 * shape. Routes only depend on currentUser(), requireUser and requireStaff.
 *
 * For local development, DEV_USER_EMAIL treats every request as that user, and
 * the account menu can switch to any other user. It must never be set on a
 * server that others can reach.
 */
export const devMode = Boolean(process.env.DEV_USER_EMAIL?.trim());
const devUserEmail = process.env.DEV_USER_EMAIL?.trim() || null;
const devUserRole = process.env.DEV_USER_ROLE?.trim() || 'admin';
const DEV_COOKIE = 'atm_dev_user';

export const signInAvailable = false;
export const STAFF_ROLES = new Set(['agent', 'admin']);
export const isStaff = user => Boolean(user && STAFF_ROLES.has(user.role));

export const BOT = { email: 'assist@bot.support.invalid', name: 'ATM Assist' };
export let botUserId = null;

export const userColumns = 'id, email, display_name AS "displayName", role, settings';

export async function upsertUser(email, { role, name } = {}) {
  const { rows } = await db.query(
    `INSERT INTO users (email, role, display_name) VALUES ($1, COALESCE($2, 'customer'), $3)
     ON CONFLICT ((lower(email))) DO UPDATE
       SET role = COALESCE($2, users.role), display_name = COALESCE($3, users.display_name)
     RETURNING ${userColumns}`,
    [email, role ?? null, name ?? null],
  );
  return rows[0];
}

async function initAuth() {
  // Every reachable deployment on Vercel, previews included, is public: impersonation there would let anyone act as anyone.
  if (devMode && process.env.VERCEL) throw new Error('DEV_USER_EMAIL must not be set on Vercel.');
  botUserId = (await upsertUser(BOT.email, { role: 'bot', name: BOT.name })).id;
  if (!devMode) return;
  console.warn(`DEV_USER_EMAIL is set: requests are treated as ${devUserEmail} (${devUserRole}) and anyone can switch user. Use this for local development only.`);
  if (!['customer', 'agent', 'admin'].includes(devUserRole)) throw new Error('DEV_USER_ROLE must be customer, agent or admin.');
  await upsertUser(devUserEmail, { role: devUserRole });
}

let initializing = null;

// Initializes once per process. A serverless instance calls it on its first request; a failure is retried on the next.
export function ready() {
  initializing ??= initAuth().catch(error => {
    initializing = null;
    throw error;
  });
  return initializing;
}

function devCookie(req) {
  const match = /(?:^|;\s*)atm_dev_user=([^;]+)/.exec(req.headers.cookie ?? '');
  return match ? decodeURIComponent(match[1]) : null;
}

export async function currentUser(req) {
  if (!devMode) return null;
  const email = devCookie(req) || devUserEmail;
  const { rows } = await db.query(
    `SELECT ${userColumns} FROM users WHERE lower(email) = lower($1) AND role <> 'bot'`,
    [email],
  );
  return rows[0] ?? null;
}

export async function attachUser(req, _res, next) {
  req.user = await currentUser(req);
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
  next();
}

export function requireStaff(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Only the support team can do this.' });
  next();
}

// Development only: switch the signed-in user without authentication.
export function devRoutes(app) {
  if (!devMode) return;
  app.get('/api/dev/users', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT email, display_name AS "displayName", role FROM users WHERE role <> 'bot' ORDER BY role, email`,
    );
    res.json({ users: rows });
  });
  app.post('/api/dev/switch', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const { rowCount } = await db.query(`SELECT 1 FROM users WHERE lower(email) = lower($1) AND role <> 'bot'`, [email]);
    if (!rowCount) return res.status(404).json({ error: 'No such user.' });
    res.cookie(DEV_COOKIE, email, { httpOnly: true, sameSite: 'strict', path: '/' });
    res.json({ ok: true });
  });
}
