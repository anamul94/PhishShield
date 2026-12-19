const GENERIC_PARAMS = ['url', 'u', 'redirect', 'target'];
const MAX_UNWRAP_DEPTH = 3;

function isPrivateIPv4(h: string): boolean {
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const a = +m[1];
  const b = +m[2];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

// shortcut: IPv4-mapped IPv6 (::ffff:10.0.0.1) is not recognised; add if it shows up in practice.
function isSkippedHost(host: string): boolean {
  const h = host.replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (h.startsWith('[')) {
    const v6 = h.slice(1, -1);
    return v6 === '::1' || v6 === '::' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
  }
  return isPrivateIPv4(h);
}

/**
 * Resolve against `base`, keep only public http(s), drop the fragment.
 * The URL parser already lowercases the host and converts IDN to punycode.
 */
export function normalizeUrl(raw: string, base?: string): string | null {
  const s = raw.trim();
  if (!s || s.startsWith('#')) return null;
  let u: URL;
  try {
    u = new URL(s, base);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (isSkippedHost(u.hostname)) return null;
  u.hash = '';
  return u.href;
}

/** If this is a known/generic redirect wrapper, return the embedded http(s) target. */
export function unwrapTarget(href: string): string | null {
  const u = new URL(href);
  const params = [...GENERIC_PARAMS]; // covers Outlook Safe Links (url) and Facebook (u)
  if (/^(www\.)?google\.[a-z.]+$/.test(u.hostname) && u.pathname === '/url') params.push('q');
  for (const p of params) {
    const v = u.searchParams.get(p);
    if (v && /^https?:\/\//i.test(v)) return v;
  }
  return null;
}

/** Normalized URL plus every redirect target nested inside it (wrapper first), deduplicated. */
export function extractUrls(raw: string, base?: string): string[] {
  const out = new Set<string>();
  let cur: string | null = raw;
  for (let i = 0; i <= MAX_UNWRAP_DEPTH && cur; i++) {
    const n = normalizeUrl(cur, i === 0 ? base : undefined);
    if (!n) break;
    out.add(n);
    cur = unwrapTarget(n);
  }
  return [...out];
}

export const normalizeAll = (raws: string[], base?: string): string[] => [
  ...new Set(raws.flatMap((r) => extractUrls(r, base))),
];
