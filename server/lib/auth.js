import { db } from '../db/index.js';
import { newAccountEmail, welcomeEmail } from './emails.js';
import { sendInBackground } from './mailer.js';
import { authUrl, verifyAuthToken } from './neon-auth.js';

/*
 * Identity seam. People sign up and sign in with Neon Auth in the browser, which
 * sends its token as `Authorization: Bearer <jwt>`. attachUser verifies it and finds
 * the portal user with that Neon id, or, the first time, links the portal user with
 * the same email. So tickets raised before signing up show up for them, and staff
 * accounts made with `npm run users` keep their role. Routes only depend on
 * req.user, requireUser and requireStaff.
 *
 * For local development, DEV_USER_EMAIL treats every request as that user, and
 * the account menu can switch to any other user. It must never be set on a
 * server that others can reach.
 */
export const devMode = Boolean(process.env.DEV_USER_EMAIL?.trim());
const devUserEmail = process.env.DEV_USER_EMAIL?.trim() || null;
const devUserRole = process.env.DEV_USER_ROLE?.trim() || 'admin';
const DEV_COOKIE = 'atm_dev_user';

export const signInAvailable = Boolean(authUrl) && !devMode;
export const STAFF_ROLES = new Set(['agent', 'admin']);
export const isStaff = user => Boolean(user && STAFF_ROLES.has(user.role));
// The support portal is for paying customers: only they and the support team raise tickets.
export const SUBMIT_ROLES = new Set(['paid', 'agent', 'admin']);
export const canSubmit = user => Boolean(user && SUBMIT_ROLES.has(user.role));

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
  if (!authUrl && !devMode) console.warn('NEON_AUTH_URL is not set: nobody can sign in.');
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

function readCookie(req, name) {
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? '');
  return match ? decodeURIComponent(match[1]) : null;
}

/*
 * Images in messages load with <img src="/api/attachments/…">, which can't send a
 * header. So a verified token is also kept in a cookie that only that path receives,
 * and that is only accepted for reads.
 */
const AUTH_COOKIE = 'atm_auth';

const authCookieOptions = req => ({
  httpOnly: true,
  sameSite: 'lax',
  path: '/api/attachments',
  secure: req.secure || req.get('x-forwarded-proto') === 'https',
});

export function clearAuthCookie(req, res) {
  res.clearCookie(AUTH_COOKIE, authCookieOptions(req));
}

const selectByAuthId = authId =>
  db.query(`SELECT ${userColumns} FROM users WHERE auth_id = $1 AND role <> 'bot'`, [authId]);

// The portal user for a verified Neon identity, created or linked on first sign-in.
async function linkedUser(identity) {
  const { rows } = await selectByAuthId(identity.authId);
  if (rows[0]) {
    // Neon verified a new address: follow it, unless another account already uses it.
    if (rows[0].email.toLowerCase() !== identity.email.toLowerCase()) {
      try {
        await db.query('UPDATE users SET email = $2 WHERE id = $1', [rows[0].id, identity.email]);
        rows[0].email = identity.email;
      } catch (error) {
        if (error.code !== '23505') throw error;
      }
    }
    return rows[0];
  }

  try {
    const inserted = await db.query(
      `INSERT INTO users (email, role, display_name, auth_id) VALUES ($1, 'customer', NULLIF($2, ''), $3)
       ON CONFLICT ((lower(email))) DO UPDATE
         SET auth_id = EXCLUDED.auth_id, display_name = COALESCE(users.display_name, EXCLUDED.display_name)
         WHERE users.auth_id IS NULL AND users.role <> 'bot'
       RETURNING ${userColumns}`,
      [identity.email, identity.name, identity.authId],
    );
    const created = inserted.rows[0];
    if (!created) {
      console.warn('A Neon Auth user signed in with an email that is linked to another account.');
      return null;
    }
    // This runs once per person: their first signed-in request with a verified email.
    sendInBackground(welcomeEmail(created), newAccountEmail(created));
    return created;
  } catch (error) {
    // Two first requests at once: the other one linked the user.
    if (error.code !== '23505') throw error;
    return (await selectByAuthId(identity.authId)).rows[0] ?? null;
  }
}

async function devUser(req) {
  const email = readCookie(req, DEV_COOKIE) || devUserEmail;
  const { rows } = await db.query(
    `SELECT ${userColumns} FROM users WHERE lower(email) = lower($1) AND role <> 'bot'`,
    [email],
  );
  return rows[0] ?? null;
}

/*
 * Sets req.user, and req.authState: 'signed-in', 'signed-out', 'unverified' for a
 * valid token whose email isn't verified yet, 'invalid' for a token that doesn't
 * verify, or 'conflict' when its email is linked to a different Neon user. Tickets
 * are matched to people by email, so an unverified address never counts as signed in.
 */
export async function attachUser(req, res, next) {
  if (devMode) {
    req.user = await devUser(req);
    req.authState = req.user ? 'signed-in' : 'signed-out';
    return next();
  }

  const bearer = /^Bearer\s+(\S+)$/i.exec(req.get('authorization') ?? '')?.[1] ?? null;
  // The attachment cookie counts only where it is meant for: reading files.
  const forFiles = ['GET', 'HEAD'].includes(req.method) && req.originalUrl.startsWith('/api/attachments/');
  const cookieToken = forFiles ? readCookie(req, AUTH_COOKIE) : null;
  const identity = await verifyAuthToken(bearer ?? cookieToken);

  req.user = identity?.emailVerified ? await linkedUser(identity) : null;
  // 'invalid': a token was sent but didn't verify. 'conflict': its email belongs to another sign-in account.
  req.authState = req.user ? 'signed-in'
    : identity ? (identity.emailVerified ? 'conflict' : 'unverified')
    : bearer ? 'invalid' : 'signed-out';

  if (bearer && req.user && readCookie(req, AUTH_COOKIE) !== bearer) {
    res.cookie(AUTH_COOKIE, bearer, { ...authCookieOptions(req), maxAge: Math.max(identity.expiresAt - Date.now(), 0) });
  }
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
  next();
}

export function requireSubmitter(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to raise a ticket.' });
  if (!canSubmit(req.user)) return res.status(403).json({ error: 'Raising tickets is for paid customers. Contact the support team to upgrade your account.' });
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
