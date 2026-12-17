import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

/*
 * Who is signed in, as the server reports it. The server owns authentication;
 * this provider only reads the session and calls its endpoints, so adding a
 * real sign-in later needs no change to the pages that use it.
 */
const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, signInAvailable: false });

  useEffect(() => {
    api('/api/session').then(
      ({ user, signInAvailable }) => setState({ loading: false, user, signInAvailable }),
      () => setState({ loading: false, user: null, signInAvailable: false }),
    );
  }, []);

  const signIn = useCallback(async credentials => {
    const { user } = await api('/api/session', { method: 'POST', body: credentials });
    setState(previous => ({ ...previous, user }));
  }, []);

  const signOut = useCallback(async () => {
    await api('/api/session', { method: 'DELETE' });
    setState(previous => ({ ...previous, user: null }));
  }, []);

  const updateUser = useCallback(changes => {
    setState(previous => ({ ...previous, user: previous.user && { ...previous.user, ...changes } }));
  }, []);

  const value = useMemo(() => ({ ...state, signIn, signOut, updateUser }), [state, signIn, signOut, updateUser]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}
