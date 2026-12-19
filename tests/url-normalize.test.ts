import { describe, expect, it } from 'vitest';
import { extractUrls, normalizeAll, normalizeUrl } from '../src/lib/url-normalize';

describe('normalizeUrl', () => {
  it('resolves relative URLs against the base', () => {
    expect(normalizeUrl('/a/b?x=1', 'https://example.com/page')).toBe(
      'https://example.com/a/b?x=1',
    );
    expect(normalizeUrl('c', 'https://example.com/a/b')).toBe('https://example.com/a/c');
  });
  it('keeps only http(s)', () => {
    for (const bad of [
      'mailto:a@b.com',
      'tel:+1555',
      'javascript:alert(1)',
      'data:text/html,hi',
      'chrome://settings',
      'about:blank',
      'ftp://example.com/',
    ])
      expect(normalizeUrl(bad, 'https://example.com/')).toBeNull();
  });
  it('drops anchor-only links and fragments', () => {
    expect(normalizeUrl('#top', 'https://example.com/')).toBeNull();
    expect(normalizeUrl('https://example.com/a#frag')).toBe('https://example.com/a');
  });
  it('lowercases host and punycodes IDN', () => {
    expect(normalizeUrl('https://EXAMPLE.com/Path')).toBe('https://example.com/Path');
    expect(normalizeUrl('https://bücher.example/')).toBe('https://xn--bcher-kva.example/');
  });
  it('skips localhost, .local and private/reserved IPs', () => {
    for (const u of [
      'http://localhost/',
      'http://printer.local/',
      'http://10.1.2.3/',
      'http://172.16.0.1/',
      'http://172.31.255.255/',
      'http://192.168.1.1/',
      'http://127.0.0.1:8080/',
      'http://[::1]/',
    ])
      expect(normalizeUrl(u), u).toBeNull();
  });
  it('keeps public IPs next to private ranges', () => {
    expect(normalizeUrl('http://172.32.0.1/')).toBe('http://172.32.0.1/');
    expect(normalizeUrl('http://8.8.8.8/')).toBe('http://8.8.8.8/');
  });
});

describe('extractUrls (redirect unwrapping)', () => {
  const target = 'https://evil.example/login';
  const enc = encodeURIComponent(target);
  it('Google ?q= and ?url=', () => {
    expect(extractUrls(`https://www.google.com/url?q=${enc}&sa=D`)).toEqual([
      `https://www.google.com/url?q=${enc}&sa=D`,
      target,
    ]);
    expect(extractUrls(`https://www.google.com/url?url=${enc}`)[1]).toBe(target);
  });
  it('Outlook Safe Links', () => {
    const w = `https://nam02.safelinks.protection.outlook.com/?url=${enc}&data=abc`;
    expect(extractUrls(w)).toEqual([w, target]);
  });
  it('Facebook', () => {
    expect(extractUrls(`https://l.facebook.com/l.php?u=${enc}`)[1]).toBe(target);
  });
  it('generic url/u/redirect/target params', () => {
    for (const p of ['url', 'u', 'redirect', 'target'])
      expect(extractUrls(`https://track.example/go?${p}=${enc}`)[1]).toBe(target);
  });
  it('ignores params that are not full http(s) URLs', () => {
    expect(extractUrls('https://x.example/?url=/relative&u=javascript:alert(1)')).toHaveLength(1);
    expect(extractUrls('https://example.com/?q=https://evil.example')).toHaveLength(1); // q only for google.com/url
  });
  it('unwraps nested wrappers and drops private targets', () => {
    const inner = `https://l.facebook.com/l.php?u=${enc}`;
    const outer = `https://www.google.com/url?q=${encodeURIComponent(inner)}`;
    expect(extractUrls(outer)).toEqual([outer, inner, target]);
    expect(
      extractUrls(`https://x.example/?url=${encodeURIComponent('http://10.0.0.1/')}`),
    ).toHaveLength(1);
  });
});

describe('normalizeAll', () => {
  it('deduplicates after normalization', () => {
    expect(
      normalizeAll(
        ['https://EXAMPLE.com/a#x', 'https://example.com/a#y', '/a', 'mailto:a@b.c'],
        'https://example.com/',
      ),
    ).toEqual(['https://example.com/a']);
  });
});
