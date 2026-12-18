import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { authClient, authToken } from './auth-client.js';

/*
 * Who is signed in. Accounts live in Neon Auth: this provider signs people up, in
 * and out there, and the support API reads the token Neon issues. `user` is the
 * portal user the server reports, so pages never talk to Neon Auth directly.
 *
 * The API only trusts verified email addresses, because tickets are matched to
 * people by email. Methods that leave an address unverified resolve with
 * { needsVerification: true }; the sign-in page then asks for the emailed code.
 */
const SessionContext = createContext(null);

const messages = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password don’t match an account.',
  INVALID_EMAIL: 'Enter a valid email address.',
  PASSWORD_TOO_SHORT: 'Use a password of at least 8 characters.',
  PASSWORD_TOO_LONG: 'That password is too long.',
  INVALID_OTP: 'That code isn’t right. Check the latest email we sent.',
  OTP_EXPIRED: 'That code has expired. Send a new one.',
  TOO_MANY_ATTEMPTS: 'Too many attempts. Send a new code and try again.',
};

// Neon Auth answers { data, error } instead of throwing. This turns an error into a readable one.
async function call(request) {
  if (!authClient) throw new Error('Sign-in isn’t set up on this portal yet.');
  let result;
  try {
    result = await request(authClient);
  } catch {
    throw new Error('We couldn’t reach the sign-in service. Check your connection and try again.');
  }
  const { data, error } = result ?? {};
  if (error) {
    const code = error.code ?? '';
    const failure = new Error(
      messages[code] ??
      (code.startsWith('USER_ALREADY_EXISTS') ? 'An account with this email already exists. Sign in instead.' : null) ??
      (error.status === 429 ? 'Too many attempts. Wait a minute and try again.' : null) ??
      error.message ?? 'Something went wrong. Please try again.',
    );
    failure.code = code;
    throw failure;
  }
  return data;
}

// Neon accepted the credentials but the support API doesn't see a session. Say why instead of doing nothing.
function noSession({ authState, hasToken }) {
  if (authState === 'error') {
    return new Error('Your password was accepted, but the support service didn’t answer. Please try again in a minute.');
  }
  if (!hasToken) {
    return new Error('Your password was accepted, but your browser didn’t keep the sign-in. Allow cookies for this site (or turn off third-party cookie blocking), then reload and try again.');
  }
  if (authState === 'conflict') {
    return new Error('This email address is already linked to a different sign-in account. Contact the support team to fix it.');
  }
  return new Error('Your password was accepted, but the support service couldn’t confirm your sign-in. Please try again in a minute, or contact the support team.');
}

export function SessionProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, authState: 'signed-out', signInAvailable: false });
  // A one-off confirmation shown at the top of the next page, such as "Your account is ready".
  const [flash, setFlash] = useState('');

  const refresh = useCallback(async () => {
    // Whether the browser has a sign-in token to send, to tell a blocked cookie from a refused token.
    const hasToken = Boolean(await authToken());
    try {
      const { user, authState = 'signed-out', signInAvailable } = await api('/api/session');
      // The address waiting for its code, from Neon's session, so the code step survives a reload.
      const authEmail = authState === 'unverified' ? (await authClient?.getSession())?.data?.user?.email ?? '' : '';
      const next = { loading: false, user, authState, authEmail, signInAvailable, hasToken };
      setState(next);
      return next;
    } catch {
      // 'error' only explains a failed sign-in; nothing else treats it as signed in.
      const next = { loading: false, user: null, authState: 'error', signInAvailable: false, hasToken };
      setState(next);
      return next;
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const sendVerificationCode = useCallback(email =>
    call(client => client.emailOtp.sendVerificationOtp({ email, type: 'email-verification' })), []);

  const signIn = useCallback(async ({ email, password }) => {
    try {
      await call(client => client.signIn.email({ email, password }));
    } catch (failure) {
      // With "Verify email at signup" on, Neon refuses the sign-in and emails a new code.
      if (failure.code === 'EMAIL_NOT_VERIFIED') return { needsVerification: true };
      throw failure;
    }
    const next = await refresh();
    if (next.user) return { needsVerification: false, user: next.user };
    if (next.authState !== 'unverified') throw noSession(next);
    await sendVerificationCode(email);
    return { needsVerification: true };
  }, [refresh, sendVerificationCode]);

  const signUp = useCallback(async ({ name, email, password }) => {
    const data = await call(client => client.signUp.email({ name, email, password }));
    // No session means Neon requires verification and has already emailed a code.
    if (!data?.token) return { needsVerification: true };
    const next = await refresh();
    if (next.user) return { needsVerification: false, user: next.user };
    if (next.authState !== 'unverified') throw noSession(next);
    await sendVerificationCode(email);
    return { needsVerification: true };
  }, [refresh, sendVerificationCode]);

  // Verifies the address, then signs in again so the next token carries the verified email.
  const verifyEmail = useCallback(async ({ email, otp, password }) => {
    await call(client => client.emailOtp.verifyEmail({ email, otp }));
    if (password) await call(client => client.signIn.email({ email, password }));
    const next = await refresh();
    if (password && !next.user) throw noSession(next);
    return next;
  }, [refresh]);

  const requestPasswordReset = useCallback(email =>
    call(client => client.emailOtp.requestPasswordReset({ email })), []);

  const resetPassword = useCallback(({ email, otp, password }) =>
    call(client => client.emailOtp.resetPassword({ email, otp, password })), []);

  const signOut = useCallback(async () => {
    await call(client => client.signOut());
    await api('/api/session', { method: 'DELETE' }).catch(() => {});
    setState(previous => ({ ...previous, user: null, authState: 'signed-out' }));
  }, []);

  const updateUser = useCallback(changes => {
    setState(previous => ({ ...previous, user: previous.user && { ...previous.user, ...changes } }));
  }, []);

  const value = useMemo(() => ({
    ...state, flash, setFlash, refresh, signIn, signUp, sendVerificationCode, verifyEmail, requestPasswordReset, resetPassword, signOut, updateUser,
  }), [state, flash, refresh, signIn, signUp, sendVerificationCode, verifyEmail, requestPasswordReset, resetPassword, signOut, updateUser]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
