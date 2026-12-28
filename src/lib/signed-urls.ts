// Signed links for private Storage files (profile photos, charity logos,
// opportunity photos), remembered for most of their lifetime.
//
// Every createSignedUrl call returns a different link, and a different link
// looks like a different picture to the phone, so it re-downloaded and
// faded in every photo whenever a page or tab opened. Reusing the same link
// (and giving expo-image the file path as its cacheKey) means a photo that
// hasn't changed shows instantly. A new photo has a new file path (uploads
// are timestamped), so it still appears as soon as it's changed.

import { supabase } from '@/lib/supabase';

const LINK_SECONDS = 60 * 60; // links last an hour...
const REUSE_MS = 50 * 60 * 1000; // ...and are reused for 50 minutes

type Entry = { url: string; at: number };
const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<string | null>>();

const key = (bucket: string, path: string) => `${bucket}/${path}`;

/** A still-fresh link already fetched for this file, or null. */
export function cachedSignedUrl(bucket: string, path: string): string | null {
  const hit = cache.get(key(bucket, path));
  return hit && Date.now() - hit.at < REUSE_MS ? hit.url : null;
}

/** The link for one file: from the cache, or fetched once (even if asked for twice at once). */
export function signedUrl(bucket: string, path: string): Promise<string | null> {
  const cached = cachedSignedUrl(bucket, path);
  if (cached) return Promise.resolve(cached);
  const k = key(bucket, path);
  const pending = inFlight.get(k);
  if (pending) return pending;
  const request = supabase.storage
    .from(bucket)
    .createSignedUrl(path, LINK_SECONDS)
    .then(({ data }) => {
      const url = data?.signedUrl ?? null;
      if (url) cache.set(k, { url, at: Date.now() });
      return url;
    })
    .catch(() => null)
    .finally(() => inFlight.delete(k));
  inFlight.set(k, request);
  return request;
}

/** Links for several files in one request (only the ones not already cached). */
export async function signedUrls(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const missing: string[] = [];
  for (const p of paths) {
    const hit = cachedSignedUrl(bucket, p);
    if (hit) result[p] = hit;
    else missing.push(p);
  }
  if (missing.length > 0) {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(missing, LINK_SECONDS);
    (data ?? []).forEach((d) => {
      if (d.path && d.signedUrl) {
        cache.set(key(bucket, d.path), { url: d.signedUrl, at: Date.now() });
        result[d.path] = d.signedUrl;
      }
    });
  }
  return result;
}
