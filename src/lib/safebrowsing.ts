import type { Verdict } from './types';

export const ENDPOINT = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';
export const MAX_ENTRIES_PER_REQUEST = 500;
const MAX_RETRIES = 3;
const DEFAULT_TTL_MS = 300_000;

export interface Deps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** "300s" -> 300000 */
export function parseCacheDuration(s: unknown): number {
  const n = typeof s === 'string' ? parseFloat(s) : NaN;
  return Number.isFinite(n) && n > 0 ? n * 1000 : DEFAULT_TTL_MS;
}

const canon = (u: string) => {
  try {
    return new URL(u).href;
  } catch {
    return u;
  }
};

/** Turn an API response body into one verdict per requested URL. `{}` means no matches. */
export function parseResponse(urls: string[], body: unknown): Verdict[] {
  const matches = (body as { matches?: unknown } | null)?.matches;
  const hits = new Map<string, Verdict>();
  if (Array.isArray(matches)) {
    for (const m of matches) {
      const url = m?.threat?.url;
      if (typeof url !== 'string') continue;
      const key = canon(url);
      const ttlMs = parseCacheDuration(m.cacheDuration);
      const prev = hits.get(key);
      if (prev) prev.ttlMs = Math.max(prev.ttlMs ?? 0, ttlMs);
      else hits.set(key, { url: key, status: 'unsafe', threatType: m.threatType, ttlMs });
    }
  }
  return urls.map((url) => {
    const h = hits.get(canon(url));
    return h ? { ...h, url } : { url, status: 'no_known_threat' };
  });
}

const errors = (urls: string[], reason: string): Verdict[] =>
  urls.map((url) => ({ url, status: 'error', reason }));

async function post(apiKey: string, urls: string[], d: Required<Deps>): Promise<Verdict[]> {
  const body = JSON.stringify({
    client: { clientId: 'phishshield', clientVersion: '0.1.0' },
    threatInfo: {
      threatTypes: [
        'MALWARE',
        'SOCIAL_ENGINEERING',
        'UNWANTED_SOFTWARE',
        'POTENTIALLY_HARMFUL_APPLICATION',
      ],
      platformTypes: ['ANY_PLATFORM'],
      threatEntryTypes: ['URL'],
      threatEntries: urls.map((url) => ({ url })),
    },
  });
  let reason = 'network';
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    // exponential backoff with jitter: ~0.5s, 1s, 2s
    if (attempt) await d.sleep(500 * 2 ** (attempt - 1) * (0.5 + Math.random()));
    try {
      const res = await d.fetch(`${ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      if (res.ok) {
        try {
          return parseResponse(urls, await res.json());
        } catch {
          return errors(urls, 'bad_response');
        }
      }
      reason = `http_${res.status}`;
      // 400 (bad key/request) and 403 (API off / key restricted) won't fix themselves: don't retry.
      if (res.status !== 429 && res.status < 500) break;
    } catch {
      reason = 'network';
    }
  }
  return errors(urls, reason);
}

/** Check URLs in batches of at most 500 per request. Failures become "error", never "no_known_threat". */
export async function checkUrls(
  apiKey: string,
  urls: string[],
  deps: Deps = {},
): Promise<Verdict[]> {
  const d: Required<Deps> = {
    fetch: deps.fetch ?? ((...a) => fetch(...a)),
    sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
  };
  const out: Verdict[] = [];
  for (const batch of chunk(urls, MAX_ENTRIES_PER_REQUEST))
    out.push(...(await post(apiKey, batch, d)));
  return out;
}
