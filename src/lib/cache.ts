import type { Status, Verdict } from './types';

export interface Entry {
  s: Status;
  t?: string;
  /** expiry, epoch ms */
  exp: number;
  /** last used, epoch ms (LRU) */
  used: number;
}
export type Store = Record<string, Entry>;

export const CACHE_KEY = 'cache';
export const MAX_CACHE_ENTRIES = 10000;

/** Returns fresh hits (and marks them used); expired entries are dropped. */
export function lookup(store: Store, urls: string[], now: number): Verdict[] {
  const hits: Verdict[] = [];
  for (const url of urls) {
    const e = store[url];
    if (!e) continue;
    if (e.exp <= now) {
      delete store[url];
      continue;
    }
    e.used = now;
    hits.push({ url, status: e.s, threatType: e.t });
  }
  return hits;
}

/** Unsafe uses the API's cacheDuration; no-match uses `noMatchTtlMs`; error/skipped are not cached. */
export function insert(
  store: Store,
  verdicts: Verdict[],
  noMatchTtlMs: number,
  now: number,
  cap = MAX_CACHE_ENTRIES,
) {
  for (const v of verdicts) {
    if (v.status !== 'unsafe' && v.status !== 'no_known_threat') continue;
    const ttl = v.status === 'unsafe' ? (v.ttlMs ?? noMatchTtlMs) : noMatchTtlMs;
    store[v.url] = { s: v.status, t: v.threatType, exp: now + ttl, used: now };
  }
  const keys = Object.keys(store);
  if (keys.length > cap) {
    keys.sort((a, b) => store[a].used - store[b].used);
    for (const k of keys.slice(0, keys.length - cap)) delete store[k];
  }
}

export async function loadCache(): Promise<Store> {
  return ((await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY] as Store | undefined) ?? {};
}
export const saveCache = (s: Store) => chrome.storage.local.set({ [CACHE_KEY]: s });
export const clearCache = () => chrome.storage.local.remove(CACHE_KEY);
