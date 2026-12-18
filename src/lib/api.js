import { useCallback, useEffect, useState } from 'react';
import { authHeaders } from './auth-client.js';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...await authHeaders(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('We couldn’t reach the support service. Check your connection and try again.', 0);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', response.status);
  return data;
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
