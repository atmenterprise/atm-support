import { useCallback, useEffect, useState } from 'react';
import { api, apiStream } from './api.js';

const STORAGE_KEY = 'atm-assist-session';

const remember = id => { try { id ? sessionStorage.setItem(STORAGE_KEY, id) : sessionStorage.removeItem(STORAGE_KEY); } catch { /* storage unavailable */ } };
const remembered = () => { try { return sessionStorage.getItem(STORAGE_KEY); } catch { return null; } };

/*
 * One conversation with ATM Assist. The session starts with the first message,
 * so visiting the page creates nothing, and it survives a page reload in this tab.
 * edits: changes the customer made to the ticket draft; they're sent with the next
 * message or when the ticket is created.
 */
export function useAssistant() {
  const [session, setSession] = useState(null);
  const [edits, setEdits] = useState({});
  const [pending, setPending] = useState(null); // 'message' | 'ticket' | 'resolve' | 'resume'
  const [error, setError] = useState('');
  // While ATM Assist works on a message: when it started, and the steps it has reported so far.
  const [progress, setProgress] = useState(null);
  // The time of the answer that just arrived, which the page reveals instead of showing at once.
  const [fresh, setFresh] = useState(null);

  useEffect(() => {
    const id = remembered();
    if (!id) return;
    setPending('resume');
    api(`/api/assistant/sessions/${id}`).then(
      ({ session: resumed }) => setSession(resumed),
      () => remember(null),
    ).finally(() => setPending(null));
  }, []);

  const run = useCallback(async (kind, work) => {
    setPending(kind);
    setError('');
    try {
      return await work();
    } catch (failure) {
      setError(failure.message);
      return null;
    } finally {
      setPending(null);
    }
  }, []);

  const ensureSession = useCallback(async () => {
    if (session) return session;
    const { session: created } = await api('/api/assistant/sessions', { method: 'POST' });
    remember(created.id);
    setSession(created);
    return created;
  }, [session]);

  // text: what the customer typed, or a quick reply's label. set: the quick reply's field values.
  const send = useCallback((text, { set, attachments = [] } = {}) => run('message', async () => {
    const current = await ensureSession();
    // Show the customer's message straight away while the agent thinks.
    setSession(previous => ({
      ...previous,
      messages: [...previous.messages, { role: 'user', content: text, quick: Boolean(set), attachments, at: new Date().toISOString(), suggestions: [], quickReplies: [] }],
    }));
    setProgress({ startedAt: Date.now(), steps: [] });
    try {
      const { session: next } = await apiStream(`/api/assistant/sessions/${current.id}/messages`, {
        body: { text, set, draft: edits, attachments: attachments.map(file => file.id) },
        onLine: line => {
          if (line.type !== 'step') return;
          setProgress(previous => previous && { ...previous, steps: [...previous.steps, { kind: line.kind, label: line.label }] });
        },
      });
      setFresh(next.messages.at(-1)?.at ?? null);
      setSession(next);
      setEdits({});
      return next;
    } catch (failure) {
      setSession(previous => ({ ...previous, messages: previous.messages.slice(0, -1) }));
      throw failure;
    } finally {
      setProgress(null);
    }
  }), [run, ensureSession, edits]);

  const createTicket = useCallback(email => run('ticket', async () => {
    const result = await api(`/api/assistant/sessions/${session.id}/ticket`, { method: 'POST', body: { draft: edits, email } });
    setSession(result.session);
    setEdits({});
    return result.ticket;
  }), [run, session, edits]);

  const resolve = useCallback(() => run('resolve', async () => {
    const { session: next } = await api(`/api/assistant/sessions/${session.id}/resolve`, { method: 'POST' });
    setSession(next);
  }), [run, session]);

  const reset = useCallback(() => {
    remember(null);
    setSession(null);
    setEdits({});
    setError('');
  }, []);

  const draft = session ? { ...session.draft, ...edits } : null;
  const revealed = useCallback(() => setFresh(null), []);
  return { session, draft, edits, setEdits, send, createTicket, resolve, reset, pending, error, setError, progress, fresh, revealed };
}
