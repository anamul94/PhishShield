// Brand names people impersonate -> their real registrable domains.
// shortcut: small hand-picked list; extend it (or move it to the backend) for wider coverage.
const BRANDS: Record<string, string[]> = {
  microsoft: [
    'microsoft.com',
    'microsoftonline.com',
    'office.com',
    'outlook.com',
    'live.com',
    'windows.com',
  ],
  google: ['google.com', 'googleapis.com', 'gmail.com', 'goo.gl'],
  paypal: ['paypal.com'],
  apple: ['apple.com', 'icloud.com'],
  amazon: ['amazon.com', 'amazonaws.com'],
  facebook: ['facebook.com', 'fb.com'],
  instagram: ['instagram.com'],
  whatsapp: ['whatsapp.com'],
  netflix: ['netflix.com'],
  linkedin: ['linkedin.com'],
  github: ['github.com'],
  dropbox: ['dropbox.com'],
  docusign: ['docusign.com', 'docusign.net'],
  adobe: ['adobe.com'],
  twitter: ['twitter.com', 'x.com'],
  chase: ['chase.com'],
  wellsfargo: ['wellsfargo.com'],
  bankofamerica: ['bankofamerica.com'],
  fedex: ['fedex.com'],
  coinbase: ['coinbase.com'],
  prothomalo: ['prothomalo.com'],
  bkash: ['bkash.com'],
  nagad: ['nagad.com.bd'],
  daraz: ['daraz.com.bd'],
  thedailystar: ['thedailystar.net'],
  binance: ['binance.com'],
};
const LEGIT = new Set(Object.values(BRANDS).flat());

export interface Lookalike {
  brand: string; // the real domain being imitated; '' when no specific brand is known
  reason: string;
}

const CONFUSABLES: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  х: 'x',
  у: 'y',
  і: 'i',
  ј: 'j',
  ԁ: 'd',
  ο: 'o',
  ν: 'v',
  ı: 'i',
  ɡ: 'g',
};

// RFC 3492 punycode decoder (the URL parser gives us the xn-- form).
function punyDecode(input: string): string {
  const base = 36;
  let n = 128;
  let i = 0;
  let bias = 72;
  const out: number[] = [];
  const b = Math.max(input.lastIndexOf('-'), 0);
  for (let j = 0; j < b; j++) out.push(input.charCodeAt(j));
  const adapt = (d: number, num: number, first: boolean) => {
    let delta = first ? Math.floor(d / 700) : d >> 1;
    delta += Math.floor(delta / num);
    let k = 0;
    for (; delta > 455; k += base) delta = Math.floor(delta / 35);
    return k + Math.floor((36 * delta) / (delta + 38));
  };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length;) {
    const oldi = i;
    let w = 1;
    for (let k = base; ; k += base) {
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (!(digit < base)) throw new Error('bad punycode');
      i += digit * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      w *= base - t;
    }
    const len = out.length + 1;
    bias = adapt(i - oldi, len, oldi === 0);
    n += Math.floor(i / len);
    i %= len;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

function decodeLabel(label: string): string {
  if (!label.startsWith('xn--')) return label;
  try {
    return punyDecode(label.slice(4));
  } catch {
    return label;
  }
}

/** Fold look-alike characters to plain ASCII. `oneAs` decides what the digit 1 stands for. */
function fold(s: string, oneAs: 'l' | 'i'): string {
  return [...s]
    .map((c) => CONFUSABLES[c] ?? c)
    .join('')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/[0345]|1/g, (d) => ({ '0': 'o', '3': 'e', '4': 'a', '5': 's', '1': oneAs })[d]!);
}

function editDistanceIsOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// shortcut: no public-suffix list; only common two-part suffixes (co.uk, com.au, ...) are handled.
function registrable(host: string): string {
  const l = host.split('.');
  if (l.length <= 2) return host;
  const sld = ['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'];
  return l[l.length - 1].length === 2 && sld.includes(l[l.length - 2])
    ? l.slice(-3).join('.')
    : l.slice(-2).join('.');
}

/** Does this URL's host imitate a well-known brand? Heuristic: expect some false positives. */
export const describeLookalike = (l: Lookalike) =>
  l.brand ? `looks like ${l.brand} (${l.reason})` : l.reason;

export function detectLookalike(url: string): Lookalike | null {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/\.$/, '');
  } catch {
    return null;
  }
  const reg = registrable(host);
  if (LEGIT.has(reg) || LEGIT.has(host)) return null;

  const prefix = host.slice(0, host.length - reg.length);
  const label = decodeLabel(reg.split('.')[0]);
  const variants = [fold(label, 'l'), fold(label, 'i')];

  for (const [name, domains] of Object.entries(BRANDS)) {
    const real = domains[0];
    if (domains.some((d) => prefix.includes(d + '.')))
      return { brand: real, reason: `contains ${real} as a subdomain` };
    if (label === name) continue; // same name on another TLD: too many legitimate cases to flag
    for (const v of variants) {
      const joined = v.replace(/-/g, '');
      if (joined === name) return { brand: real, reason: 'look-alike spelling' };
      if (name.length >= 6 && editDistanceIsOne(joined, name))
        return { brand: real, reason: 'one-character typo' };
      if (name.length >= 5 && v.split('-').includes(name))
        return { brand: real, reason: 'brand name inside a different domain' };
    }
  }
  // Generic: a 0/1 squeezed between letters (prothomal0.com) is a classic o/l/i swap, even for brands we don't list.
  // shortcut: legitimate names such as "web3" can trip this; only 0/1 flanked by letters are considered.
  if (/[a-z][01][a-z]|[a-z]{4,}[01]$/.test(label)) {
    return { brand: '', reason: 'a digit is used in place of a letter' };
  }
  return null;
}
