import { createRemoteJWKSet, jwtVerify } from 'jose';

/*
 * Verifies the tokens Neon Auth (Managed Better Auth) issues to the browser.
 *
 * NEON_AUTH_URL (or VITE_NEON_AUTH_URL, the name Neon's Vercel integration uses) is the
 * project's Auth Base URL from the Neon Console, such as
 * https://ep-xxx.neonauth.us-east-2.aws.neon.tech/neondb/auth. Tokens are EdDSA-signed
 * JWTs that last 15 minutes; their issuer and audience are that URL's origin.
 */
export const authUrl = (process.env.NEON_AUTH_URL || process.env.VITE_NEON_AUTH_URL)?.trim().replace(/\/+$/, '') || null;

const origin = authUrl && new URL(authUrl).origin;
// jose fetches the key set once and caches it, refetching when a token names an unknown key.
const keys = authUrl && createRemoteJWKSet(new URL(`${authUrl}/.well-known/jwks.json`));

/*
 * Returns the token's identity, or null when the token is invalid, expired, for a
 * banned user or for an unverified email address. Tickets are matched to people by
 * email, so an unverified address must never count as signed in.
 */
export async function verifyAuthToken(token) {
  if (!keys || !token) return null;
  try {
    const { payload } = await jwtVerify(token, keys, { algorithms: ['EdDSA'], issuer: origin, audience: origin });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') return null;
    if (payload.banned === true) return null;
    return {
      authId: payload.sub,
      email: payload.email,
      name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '',
      emailVerified: payload.emailVerified === true,
      expiresAt: typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now(),
    };
  } catch (error) {
    // Expired and malformed tokens are routine; an unreachable key set is not.
    // A wrong issuer or audience means NEON_AUTH_URL doesn't match the project that issued the token.
    if (error.code === 'ERR_JWT_CLAIM_VALIDATION_FAILED' && ['iss', 'aud'].includes(error.claim)) {
      console.error(`A sign-in token's "${error.claim}" claim doesn't match ${origin}: check NEON_AUTH_URL.`);
    } else if (!['ERR_JWT_EXPIRED', 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED', 'ERR_JWT_CLAIM_VALIDATION_FAILED', 'ERR_JWS_INVALID', 'ERR_JWT_INVALID'].includes(error.code)) {
      console.error('Could not verify a sign-in token:', error.code ?? error.message);
    }
    return null;
  }
}
