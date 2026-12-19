import { describe, expect, it, vi } from 'vitest';
import { chunk, checkUrls, parseCacheDuration, parseResponse } from '../src/lib/safebrowsing';

const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const noSleep = async () => {};

describe('parseResponse', () => {
  it('empty {} means no matches', () => {
    expect(parseResponse(['https://a.example/'], {})).toEqual([
      { url: 'https://a.example/', status: 'no_known_threat' },
    ]);
  });
  it('maps matches to unsafe with threat type and ttl', () => {
    const body = {
      matches: [
        { threatType: 'MALWARE', threat: { url: 'https://bad.example/' }, cacheDuration: '300s' },
      ],
    };
    const [bad, ok] = parseResponse(['https://bad.example/', 'https://ok.example/'], body);
    expect(bad).toMatchObject({ status: 'unsafe', threatType: 'MALWARE', ttlMs: 300_000 });
    expect(ok.status).toBe('no_known_threat');
  });
  it('parses cache durations', () => {
    expect(parseCacheDuration('300s')).toBe(300_000);
    expect(parseCacheDuration('1.5s')).toBe(1500);
    expect(parseCacheDuration(undefined)).toBe(300_000);
  });
});

describe('checkUrls', () => {
  const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://h${i}.example/`);

  it('1,200 URLs produce 3 requests (500/500/200)', async () => {
    const fetchMock = vi.fn(async () => json(200));
    const out = await checkUrls('k', urls(1200), { fetch: fetchMock as never, sleep: noSleep });
    expect(out).toHaveLength(1200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sizes = fetchMock.mock.calls.map(
      (c) =>
        JSON.parse((c as unknown as [string, { body: string }])[1].body).threatInfo.threatEntries
          .length,
    );
    expect(sizes).toEqual([500, 500, 200]);
  });
  it('chunk helper', () => expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]));

  it.each([400, 403])('HTTP %i is an error, not retried', async (status) => {
    const f = vi.fn(async () => json(status));
    const [v] = await checkUrls('k', urls(1), { fetch: f as never, sleep: noSleep });
    expect(v).toMatchObject({ status: 'error', reason: `http_${status}` });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('429 retries up to 3 times then errors', async () => {
    const f = vi.fn(async () => json(429));
    const [v] = await checkUrls('k', urls(1), { fetch: f as never, sleep: noSleep });
    expect(v).toMatchObject({ status: 'error', reason: 'http_429' });
    expect(f).toHaveBeenCalledTimes(4);
  });
  it('recovers when a retry succeeds', async () => {
    const f = vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValueOnce(json(200));
    const [v] = await checkUrls('k', urls(1), { fetch: f as never, sleep: noSleep });
    expect(v.status).toBe('no_known_threat');
  });
  it('network failure is an error, never no_known_threat', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('offline');
    });
    const [v] = await checkUrls('k', urls(1), { fetch: f as never, sleep: noSleep });
    expect(v.status).toBe('error');
  });
});
