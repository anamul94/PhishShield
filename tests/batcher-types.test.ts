import { describe, expect, it, vi } from 'vitest';
import { createBatcher } from '../src/lib/batcher';
import { isCheckUrlsMessage, isCheckUrlsReply } from '../src/lib/types';

describe('batcher', () => {
  it('flushes at max size and on the timer, sharing one run across callers', async () => {
    vi.useFakeTimers();
    const run = vi.fn(async (keys: string[]) => new Map(keys.map((k) => [k, k.length])));
    const add = createBatcher(run, 300, 5);
    const a = add(['a', 'bb']);
    const b = add(['a', 'ccc']); // 'a' is shared
    await vi.advanceTimersByTimeAsync(300);
    expect(await a).toEqual([1, 2]);
    expect(await b).toEqual([1, 3]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toEqual(['a', 'bb', 'ccc']);
    const c = add(['1', '2', '3', '4', '5']); // hits max immediately
    expect(run).toHaveBeenCalledTimes(2);
    await c;
    vi.useRealTimers();
  });
  it('resolves undefined when run fails', async () => {
    const add = createBatcher(async () => Promise.reject(new Error('x')), 1, 1);
    expect(await add(['a'])).toEqual([undefined]);
  });
});

describe('message validation', () => {
  it('accepts well-formed CHECK_URLS', () => {
    expect(isCheckUrlsMessage({ type: 'CHECK_URLS', urls: ['https://a/'] })).toBe(true);
  });
  it('rejects bad shapes', () => {
    for (const m of [
      null,
      'x',
      {},
      { type: 'CHECK_URLS' },
      { type: 'CHECK_URLS', urls: [1] },
      { type: 'OTHER', urls: [] },
    ])
      expect(isCheckUrlsMessage(m)).toBe(false);
    expect(isCheckUrlsMessage({ type: 'CHECK_URLS', urls: ['x'.repeat(3000)] })).toBe(false);
  });
  it('validates replies', () => {
    expect(isCheckUrlsReply({ verdicts: [{ url: 'u', status: 'unsafe' }] })).toBe(true);
    expect(isCheckUrlsReply({ verdicts: [{ url: 'u', status: 'safe' }] })).toBe(false);
    expect(isCheckUrlsReply(undefined)).toBe(false);
  });
});
