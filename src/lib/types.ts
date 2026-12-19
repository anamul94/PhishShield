export type Status = 'unsafe' | 'no_known_threat' | 'error' | 'skipped' | 'pending';

export interface Verdict {
  url: string;
  status: Status;
  threatType?: string;
  /** Cache lifetime for unsafe verdicts, from the API's cacheDuration. */
  ttlMs?: number;
  /** Error code for status "error" (e.g. "http_403"). Never contains a URL. */
  reason?: string;
}

export interface CheckUrlsMessage {
  type: 'CHECK_URLS';
  urls: string[];
}
export interface CheckUrlsReply {
  verdicts: Verdict[];
  /** No API key configured: nothing was checked. */
  noKey?: boolean;
}
export interface RescanMessage {
  type: 'RESCAN';
}

export interface TabState {
  verdicts: Record<string, Verdict>;
}
export const tabKey = (tabId: number) => `tab:${tabId}`;

const LABELS: Record<string, string> = {
  SOCIAL_ENGINEERING: 'Phishing',
  MALWARE: 'Malware',
  UNWANTED_SOFTWARE: 'Unwanted software',
  POTENTIALLY_HARMFUL_APPLICATION: 'Potentially harmful application',
};
export const threatLabel = (t?: string) => (t && LABELS[t]) || 'a threat';

export const MAX_URLS_PER_MESSAGE = 10000;
export const MAX_URL_LENGTH = 2048;
export const ADVISORY_URL = 'https://developers.google.com/safe-browsing/v4/advisory';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

export function isCheckUrlsMessage(m: unknown): m is CheckUrlsMessage {
  return (
    isObj(m) &&
    m.type === 'CHECK_URLS' &&
    Array.isArray(m.urls) &&
    m.urls.length <= MAX_URLS_PER_MESSAGE &&
    m.urls.every((u) => typeof u === 'string' && u.length <= MAX_URL_LENGTH)
  );
}

const STATUSES = ['unsafe', 'no_known_threat', 'error', 'skipped'];
export function isCheckUrlsReply(r: unknown): r is CheckUrlsReply {
  return (
    isObj(r) &&
    Array.isArray(r.verdicts) &&
    r.verdicts.every(
      (v) => isObj(v) && typeof v.url === 'string' && STATUSES.includes(v.status as string),
    )
  );
}
