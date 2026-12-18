import { createAuthClient } from '@neon/neon-js/auth';

/*
 * Neon Auth (managed Better Auth), reached through the portal's own /api/auth proxy
 * (server/lib/neon-auth.js). Neon's session lives in HttpOnly cookies on this origin,
 * which the browser sends with every /api request, so pages never handle a token.
 * Whether sign-in is set up comes from /api/session (signInAvailable).
 *
 * Calls return { data, error } instead of throwing.
 */
export const authClient = createAuthClient(`${window.location.origin}/api/auth`);
