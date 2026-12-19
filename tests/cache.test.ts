import { describe, expect, it } from 'vitest';
import { insert, lookup, type Store } from '../src/lib/cache';

const MIN = 60_000;

describe('cache', () => {
  it('no-match uses the configured TTL, then expires', () => {
    const s: Store = {};
    insert(s, [{ url: 'https://a/', status: 'no_known_threat' }], 30 * MIN, 0);
    expect(lookup(s, ['https://a/'], 29 * MIN)).toHaveLength(1);
    expect(lookup(s, ['https://a/'], 31 * MIN)).toHaveLength(0);
    expect(s['https://a/']).toBeUndefined();
  });
  it('unsafe uses the API cacheDuration', () => {
    const s: Store = {};
    insert(
      s,
      [{ url: 'https://b/', status: 'unsafe', threatType: 'MALWARE', ttlMs: 5 * MIN }],
      30 * MIN,
      0,
    );
    expect(lookup(s, ['https://b/'], 4 * MIN)[0]).toMatchObject({
      status: 'unsafe',
      threatType: 'MALWARE',
    });
    expect(lookup(s, ['https://b/'], 6 * MIN)).toHaveLength(0);
  });
  it('does not cache errors or skipped', () => {
    const s: Store = {};
    insert(
      s,
      [
        { url: 'https://c/', status: 'error' },
        { url: 'https://d/', status: 'skipped' },
      ],
      MIN,
      0,
    );
    expect(Object.keys(s)).toHaveLength(0);
  });
  it('evicts least recently used beyond the cap', () => {
    const s: Store = {};
    insert(
      s,
      [1, 2, 3].map((i) => ({ url: `https://${i}/`, status: 'no_known_threat' as const })),
      10 * MIN,
      0,
      3,
    );
    lookup(s, ['https://1/'], 5); // touch 1 -> 2 is now the oldest
    insert(s, [{ url: 'https://4/', status: 'no_known_threat' }], 10 * MIN, 10, 3);
    expect(Object.keys(s).sort()).toEqual(['https://1/', 'https://3/', 'https://4/']);
  });
});
