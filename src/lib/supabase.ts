import 'react-native-url-polyfill/auto';
import * as ExpoCrypto from 'expo-crypto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';

// Supabase sign-in links use PKCE: the app proves it's the same phone that
// asked for the email link. Its library needs WebCrypto (secure random
// numbers + SHA-256), which React Native doesn't have, so without this it
// warned "WebCrypto API is not supported" and fell back to Math.random and a
// plain (unhashed) code. Supply both from expo-crypto before it's used.
const g = globalThis as { crypto?: any };
g.crypto = g.crypto ?? {};
if (typeof g.crypto.getRandomValues !== 'function') {
  g.crypto.getRandomValues = ExpoCrypto.getRandomValues;
}
if (!g.crypto.subtle) {
  g.crypto.subtle = {
    digest: (algorithm: string | { name: string }, data: BufferSource) =>
      ExpoCrypto.digest(
        (typeof algorithm === 'string' ? algorithm : algorithm.name) as ExpoCrypto.CryptoDigestAlgorithm,
        data
      ),
  };
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables:', {
    url: supabaseUrl ? 'set' : 'MISSING',
    key: supabaseAnonKey ? 'set' : 'MISSING',
  });
  throw new Error(
    'Supabase environment variables not configured. Check .env file and ensure EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are set.'
  );
}

const memoryStorage = {
  data: new Map<string, string>(),
  getItem: async (key: string) => memoryStorage.data.get(key) ?? null,
  setItem: async (key: string, value: string) => memoryStorage.data.set(key, value),
  removeItem: async (key: string) => memoryStorage.data.delete(key),
};

// Falling back to memory keeps the app usable, but it means the session (and
// the PKCE verifier an emailed link needs) is lost when the app is closed.
// Say so in development, so a broken native storage module is noticed on the
// first test build instead of showing up later as "I keep getting logged out".
let warnedStorageFallback = false;
const warnStorageFallback = (err: unknown) => {
  if (!__DEV__ || warnedStorageFallback) return;
  warnedStorageFallback = true;
  console.warn('[auth] AsyncStorage unavailable; sessions will NOT persist across restarts.', err);
};

const createStorage = () => {
  return {
    getItem: async (key: string) => {
      try {
        return await AsyncStorage.getItem(key);
      } catch (err) {
        warnStorageFallback(err);
        return await memoryStorage.getItem(key);
      }
    },
    setItem: async (key: string, value: string) => {
      try {
        await AsyncStorage.setItem(key, value);
      } catch (err) {
        warnStorageFallback(err);
        await memoryStorage.setItem(key, value);
      }
    },
    removeItem: async (key: string) => {
      try {
        await AsyncStorage.removeItem(key);
      } catch (err) {
        warnStorageFallback(err);
        await memoryStorage.removeItem(key);
      }
    },
  };
};

const isWeb = Platform.OS === 'web';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: createStorage(),
    // Access tokens expire (1h by default). Without this the session silently
    // dies mid-use and every query starts failing until the app is restarted.
    autoRefreshToken: true,
    persistSession: true,
    // On native there is no URL bar for Supabase to read the callback from —
    // src/app/auth/callback.tsx processes the deep link explicitly instead.
    detectSessionInUrl: isWeb,
    // PKCE is the recommended flow for mobile: the email link carries a
    // one-time `code` that is worthless without the verifier held on-device.
    flowType: 'pkce',
  },
});

// Supabase's documented React Native pattern: the JS timer that drives token
// refresh does not run reliably while the app is backgrounded, so refresh is
// stopped on background and restarted (with an immediate refresh) on
// foreground. Without this, returning to a long-backgrounded app leaves you
// holding an expired access token.
if (!isWeb) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });

  if (AppState.currentState === 'active') {
    supabase.auth.startAutoRefresh();
  }
}
