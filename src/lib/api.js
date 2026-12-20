import { useCallback, useEffect, useState } from 'react';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const UNREACHABLE = 'We couldn’t reach the support service. Check your connection and try again.';

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', response.status);
  return data;
}

/*
 * POSTs and reads the answer as it comes: one JSON object per line. Each line's type is
 * passed to onLine; "error" lines throw. Returns the last non-error line. A server that
 * answers with plain JSON (an error, or one that doesn't stream) is read as api() would.
 */
export async function apiStream(path, { body, onLine = () => {} } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(UNREACHABLE, 0);
  }
  if (!response.ok || !response.headers.get('content-type')?.includes('application/x-ndjson')) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', response.status);
    return data;
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let last = null;
  const handle = text => {
    if (!text.trim()) return;
    const line = JSON.parse(text);
    if (line.type === 'error') throw new ApiError(line.error || 'Something went wrong. Please try again.', 502);
    last = line;
    onLine(line);
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end;
      while ((end = buffer.indexOf('\n')) !== -1) {
        handle(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
      }
    }
    handle(buffer);
  } catch (failure) {
    if (failure instanceof ApiError) throw failure;
    throw new ApiError(UNREACHABLE, 0);
  }
  if (!last) throw new ApiError(UNREACHABLE, 0);
  return last;
}

// Loads a GET endpoint. Pass null as the path to skip loading.
export function useApi(path) {
  // `key` records which request the result belongs to, so a changed path reads as loading straight away.
  const [attempt, setAttempt] = useState(0);
  const key = path && `${attempt}:${path}`;
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    if (!key) return;
    let current = true;
    api(path).then(
      data => current && setResult({ key, data, error: null }),
      error => current && setResult({ key, data: null, error }),
    );
    return () => { current = false; };
  }, [key, path]);

  const reload = useCallback(() => setAttempt(value => value + 1), []);
  const settled = Boolean(key) && result.key === key;
  return {
    data: settled ? result.data : null,
    error: settled ? result.error : null,
    loading: Boolean(key) && !settled,
    reload,
  };
}
