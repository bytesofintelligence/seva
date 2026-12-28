// Tapping the tab you're already on refreshes that page. The tab bar calls
// requestTabRefresh(name); the page listens with useTabRefresh(name, reload).

import { useEffect, useRef } from 'react';

const listeners = new Map<string, Set<() => void>>();

export function requestTabRefresh(tab: string) {
  listeners.get(tab)?.forEach((fn) => fn());
}

export function useTabRefresh(tab: string, reload: () => unknown) {
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  useEffect(() => {
    const fn = () => {
      latest.current();
    };
    if (!listeners.has(tab)) listeners.set(tab, new Set());
    listeners.get(tab)!.add(fn);
    return () => {
      listeners.get(tab)?.delete(fn);
    };
  }, [tab]);
}
