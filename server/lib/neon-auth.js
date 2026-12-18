import express from 'express';
import { handleAuthProxyRequest } from '@neon/auth/server';

/*
 * Neon Auth (managed Better Auth), served from the portal's own origin.
 *
 * The browser talks to /api/auth/*, which this proxies to Neon. Neon's session
 * cookies are then first-party and HttpOnly, so browsers that block third-party
 * cookies (Safari, Brave, private windows) keep people signed in, and no token is
 * ever readable by page scripts.
 *
 * NEON_AUTH_BASE_URL       the Auth Base URL from the Neon Console (NEON_AUTH_URL and
 *                          VITE_NEON_AUTH_URL are accepted too), e.g.
 *                          https://ep-xxx.neonauth.us-east-2.aws.neon.tech/neondb/auth
 * NEON_AUTH_COOKIE_SECRET  at least 32 random characters (openssl rand -hex 32). Signs the
 *                          cached session cookie. Keep it the same across deployments.
 */
export const authUrl = (process.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_URL || process.env.VITE_NEON_AUTH_URL)
  ?.trim().replace(/\/+$/, '') || null;
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET?.trim() || '';

export const authConfigured = Boolean(authUrl && cookieSecret.length >= 32);
if (authUrl && !authConfigured) console.warn('NEON_AUTH_COOKIE_SECRET must be at least 32 characters: nobody can sign in.');

// Neon's session cookie. Without it there is no session to look up.
const SESSION_COOKIE = '__Secure-neon-auth.session_token';

// The origin the browser used, for the URL of the Web Request handed to Neon's toolkit.
function requestOrigin(req) {
  const proto = req.get('x-forwarded-proto')?.split(',')[0].trim() || req.protocol;
  return `${proto}://${req.get('host')}`;
}

function webRequest(req, url, { method = req.method, body } = {}) {
  const headers = new Headers();
  for (const name of ['cookie', 'user-agent', 'authorization', 'referer', 'content-type', 'origin', 'x-neon-client-info']) {
    const value = req.get(name);
    if (value) headers.set(name, value);
  }
  // Neon checks the origin against the project's trusted domains.
  if (!headers.has('origin')) headers.set('origin', requestOrigin(req));
  const hasBody = body?.length && !['GET', 'HEAD'].includes(method);
  return new Request(url, { method, headers, body: hasBody ? body : undefined });
}

function forwardCookies(response, res) {
  for (const cookie of response.headers.getSetCookie()) res.append('Set-Cookie', cookie);
}

const proxy = (request, path) => handleAuthProxyRequest({ request, path, baseUrl: authUrl, cookieSecret, sameSite: 'lax' });

/*
 * /api/auth/*: sign up, sign in, verify email, reset password, sign out and
 * get-session, proxied to Neon with its cookies rewritten for this origin.
 */
export function authProxyRoutes(app) {
  app.use('/api/auth', express.raw({ type: () => true, limit: '64kb' }), async (req, res) => {
    if (!authConfigured) return res.status(503).json({ message: 'Sign-in isn’t set up on this portal yet.' });
    const path = req.path.replace(/^\/+/, '');
    if (!path || path.includes('..')) return res.status(404).json({ message: 'Not found.' });

    const response = await proxy(webRequest(req, `${requestOrigin(req)}${req.originalUrl}`, { body: req.body }), path);
    res.status(response.status);
    for (const [name, value] of response.headers) {
      // fetch has already decoded the body, so its encoding and length no longer apply.
      if (!['set-cookie', 'content-encoding', 'content-length'].includes(name)) res.set(name, value);
    }
    forwardCookies(response, res);
    res.send(Buffer.from(await response.arrayBuffer()));
  });
}

/*
 * The Neon user behind this request's session cookie, or null. Uses the signed
 * session cache cookie when it's fresh (5 minutes), and Neon otherwise. A
 * refreshed cache cookie is passed on to the browser.
 */
export async function sessionIdentity(req, res) {
  if (!authConfigured || !req.get('cookie')?.includes(SESSION_COOKIE)) return null;
  try {
    const response = await proxy(webRequest(req, `${requestOrigin(req)}/api/auth/get-session`, { method: 'GET' }), 'get-session');
    forwardCookies(response, res);
    if (!response.ok) return null;
    const data = await response.json().catch(() => null);
    const { user, session } = data ?? {};
    if (!user?.id || typeof user.email !== 'string' || !session) return null;
    if (session.userId && session.userId !== user.id) return null;
    if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) return null;
    if (user.banned === true) return null;
    return {
      authId: user.id,
      email: user.email,
      name: typeof user.name === 'string' ? user.name.trim().slice(0, 80) : '',
      emailVerified: user.emailVerified === true,
    };
  } catch (error) {
    console.error('Could not check a sign-in session:', error.code ?? error.message);
    return null;
  }
}
