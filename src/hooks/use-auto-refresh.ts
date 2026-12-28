// Quiet background refresh for the main pages (Browse, Schedule, Donate,
// Dashboard, Sponsors), only while that page is the one on screen:
//
//   * when the app comes back to the foreground (switching back from another
//     app, or unlocking the phone with SEVA open);
//   * every 5 minutes while it stays open.
//
// Nothing runs while the app is in the background or another page is open.
// The reload is the page's normal fetch, which no longer shows a spinner or
// resets the scroll after the first load.

import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';

export const AUTO_REFRESH_MS = 5 * 60 * 1000;

export function useAutoRefresh(reload: () => unknown, intervalMs: number = AUTO_REFRESH_MS) {
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });

  // Back from the background: refresh now (if this page is the one showing).
  const focusedRef = useRef(focused);
  useEffect(() => {
    focusedRef.current = focused;
  }, [focused]);
  useEffect(() => {
    let previous: string = AppState.currentState ?? 'active';
    const sub = AppState.addEventListener('change', (next) => {
      if (previous.match(/inactive|background/) && next === 'active' && focusedRef.current) {
        latest.current();
      }
      previous = next;
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  // Every few minutes while the page is on screen and the app is open.
  useEffect(() => {
    if (!focused || !appActive) return;
    const timer = setInterval(() => latest.current(), intervalMs);
    return () => clearInterval(timer);
  }, [focused, appActive, intervalMs]);
}
