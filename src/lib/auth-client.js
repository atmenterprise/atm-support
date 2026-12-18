import { createAuthClient } from '@neon/neon-js/auth';

/*
 * Neon Auth (Managed Better Auth). NEON_AUTH_URL, or VITE_NEON_AUTH_URL as Neon's Vercel
 * integration names it, is the project's Auth Base URL from the Neon Console, read at
 * build time (see vite.config.js). Without it, nobody can sign in.
 *
 * Calls return { data, error } instead of throwing.
 */
export const authUrl = (import.meta.env.NEON_AUTH_URL || import.meta.env.VITE_NEON_AUTH_URL)?.trim().replace(/\/+$/, '') || null;
export const authClient = authUrl ? createAuthClient(authUrl) : null;

// A short-lived JWT for the support API, or null when signed out. The client caches
// the session and refreshes the token when it is about to expire.
export async function authToken() {
  if (!authClient) return null;
  try {
    const { data } = await authClient.getSession();
    return data?.session?.token ?? null;
  } catch {
    return null;
  }
}

export async function authHeaders() {
  const token = await authToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
