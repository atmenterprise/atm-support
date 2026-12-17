import { useSyncExternalStore } from 'react';

const listeners = new Set();

function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export function navigate(to, { replace = false } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  window.scrollTo(0, 0);
  listeners.forEach(listener => listener());
}

export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

// One value from the query string, such as ?q= on the knowledge base.
export function useSearchParam(name) {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return new URLSearchParams(search).get(name) ?? '';
}

// Returns the params of the first matching pattern, such as '/tickets/:reference'.
export function matchPath(pattern, path) {
  const names = [];
  const source = pattern.replace(/:(\w+)/g, (_match, name) => {
    names.push(name);
    return '([^/]+)';
  });
  const match = new RegExp(`^${source}/?$`).exec(path);
  return match && Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(match[index + 1])]));
}

export function Link({ to, onClick, ...props }) {
  function click(event) {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }
  return <a href={to} onClick={click} {...props} />;
}
