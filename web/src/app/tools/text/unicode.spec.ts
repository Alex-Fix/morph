import { describe, expect, it } from 'vitest';
import { cleanInvisible, hiddenMask, inspect, mixedScripts, normalizations, revealInvisible } from './unicode';

describe('inspect', () => {
  it('reports code points, UTF-8 and UTF-16', () => {
    const [a, e, smile] = inspect('Aé\u{1F600}').chars;
    expect(a.hex).toBe('U+0041');
    expect(a.utf8).toBe('41');
    expect(e.utf8).toBe('C3 A9');
    expect(smile.hex).toBe('U+1F600');
    expect(smile.utf8).toBe('F0 9F 98 80');
    expect(smile.utf16).toBe('D83D DE00');
  });
  it('marks invisible characters and names well-known ones', () => {
    const c = inspect('a​b c‮').chars;
    expect(c.map((x) => x.invisible)).toEqual([false, true, false, true, false, true]);
    expect(c[1].note).toBe('Zero width space');
    expect(c[3].note).toBe('No-break space');
    expect(inspect('a b\n').chars.some((x) => x.invisible)).toBe(false);
  });
  it('knows categories and scripts', () => {
    const [d, l, cy] = inspect('5aа').chars;
    expect(d.category).toBe('Digit');
    expect(l.script).toBe('Latin');
    expect(cy.script).toBe('Cyrillic');
  });
  it('flags a lone surrogate and caps long input', () => {
    expect(inspect('\ud800').chars[0].category).toMatch(/Lone surrogate/);
    const r = inspect('x'.repeat(2500));
    expect(r.chars.length).toBe(2000);
    expect(r.truncated).toBe(true);
  });
});

describe('look-alikes and cleanup', () => {
  it('detects a word mixing Latin and Cyrillic', () => {
    expect(mixedScripts('pаypal')).toBe(true);
    expect(mixedScripts('paypal привет')).toBe(false);
  });
  it('reveals and removes invisible characters', () => {
    expect(revealInvisible('a​b')).toBe('a<U+200B>b');
    expect(cleanInvisible('a​b c﻿')).toBe('ab c');
    expect(cleanInvisible('x\ny\tz')).toBe('x\ny\tz');
  });
  it('lists four normalization forms', () => {
    const n = normalizations('é');
    expect(n.map((x) => x.form)).toEqual(['NFC', 'NFD', 'NFKC', 'NFKD']);
    expect(n[0].codePoints).toBe(1);
    expect(n[1].same).toBe(true);
    expect(normalizations('ﬁ')[2].text).toBe('fi');
  });
  it('keeps joiners inside emoji and scripts but flags stray ones and hidden fillers', () => {
    expect(hiddenMask('\u{1F468}\u200d\u{1F469}')).toEqual([false, false, false]);
    expect(hiddenMask('a \u200d b').filter(Boolean)).toHaveLength(1);
    expect(cleanInvisible('\u{1F468}\u200d\u{1F469}')).toBe('\u{1F468}\u200d\u{1F469}');
    expect(hiddenMask('a\u3164b\u2800\u034f').filter(Boolean)).toHaveLength(3);
    expect(hiddenMask('a\ufe0f').filter(Boolean)).toHaveLength(1);
    expect(hiddenMask('\u2764\ufe0f')).toEqual([false, false]);
  });
  it('flags and removes controls; CRLF is normal', () => {
    expect(cleanInvisible('a\u0000b')).toBe('ab');
    expect(hiddenMask('a\r\nb').some(Boolean)).toBe(false);
    expect(revealInvisible('a\r\nb')).toBe('a\r\nb');
  });
  it('sees hidden characters beyond the table cap', () => {
    expect(hiddenMask('a'.repeat(3000) + '\u200b').filter(Boolean)).toHaveLength(1);
  });
  it('does not call math or plain words mixed alphabets', () => {
    expect(mixedScripts('\u03bcm \u03c0r \u0394t')).toBe(false);
    expect(mixedScripts('\u0438/or')).toBe(false);
  });
});
