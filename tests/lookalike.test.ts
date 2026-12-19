import { describe, expect, it } from 'vitest';
import { detectLookalike } from '../src/lib/lookalike';

const brand = (u: string) => detectLookalike(u)?.brand ?? null;

describe('detectLookalike', () => {
  it('flags look-alikes', () => {
    expect(brand('https://micr0sft.com/')).toBe('microsoft.com');
    expect(brand('https://micros-oft.com/')).toBe('microsoft.com');
    expect(brand('https://rnicrosoft.com/')).toBe('microsoft.com');
    expect(brand('https://paypa1.com/')).toBe('paypal.com');
    expect(brand('https://goggle.com/')).toBe('google.com');
    expect(brand('https://microsoft-login.com/')).toBe('microsoft.com');
    expect(brand('https://paypal.com.secure-login.example/')).toBe('paypal.com');
  });
  it('flags digit-for-letter swaps even for unlisted brands', () => {
    expect(brand('https://www.prothomal0.com/')).toBe('prothomalo.com');
    expect(detectLookalike('https://examp1e.com/')?.reason).toMatch(/digit/);
  });
  it('flags Unicode homoglyphs (punycode)', () => {
    expect(brand(new URL('https://microsоft.com/').href)).toBe('microsoft.com'); // Cyrillic о
  });
  it('does not flag the real domains or unrelated sites', () => {
    for (const u of [
      'https://microsoft.com/test',
      'https://login.microsoft.com/',
      'https://microsoftonline.com/',
      'https://www.google.co.uk/',
      'https://example.com/',
      'https://www.prothomalo.com/',
      'https://wikipedia.org/',
      'https://github.com/',
    ])
      expect(brand(u), u).toBeNull();
  });
});
