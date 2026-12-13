import { describe, expect, it } from 'vitest';
import { decodeUrl, encodeUrl, fromBase64, parseJwt, toBase64, toHex, transform, utf8 } from './hash-format';

describe('hash-format', () => {
  it('encodes and decodes Base64, including non-ASCII text', () => {
    expect(toBase64(utf8('hello'))).toBe('aGVsbG8=');
    expect(transform('base64', 'encode', 'zażółć 🙂')).toBe('emHFvMOzxYLEhyDwn5mC');
    expect(transform('base64', 'decode', 'emHFvMOzxYLEhyDwn5mC')).toBe('zażółć 🙂');
  });
  it('accepts URL-safe and unpadded Base64 and whitespace', () => {
    expect(toBase64(Uint8Array.of(251, 255), true)).toBe('-_8');
    expect([...fromBase64('-_8')]).toEqual([251, 255]);
    expect(transform('base64', 'decode', 'aGVs\nbG8')).toBe('hello');
  });
  it('rejects invalid Base64 and non-text bytes', () => {
    expect(() => fromBase64('a')).toThrow();
    expect(() => fromBase64('!!!!')).toThrow();
    expect(() => transform('base64', 'decode', '/w==')).toThrow(/UTF-8/);
  });
  it('handles large byte arrays', () => {
    const big = new Uint8Array(200_000).fill(65);
    expect(fromBase64(toBase64(big)).length).toBe(200_000);
  });
  it('encodes and decodes URL components', () => {
    expect(encodeUrl('a b&c=d/é')).toBe('a%20b%26c%3Dd%2F%C3%A9');
    expect(decodeUrl('a%20b+c')).toBe('a b c');
    expect(() => decodeUrl('%E0%A4%A')).toThrow();
  });
  it('formats hex', () => expect(toHex(Uint8Array.of(0, 15, 255))).toBe('000fff'));

  describe('parseJwt', () => {
    const b64url = (o: unknown) => toBase64(utf8(JSON.stringify(o)), true);
    const token = (payload: unknown) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.c2ln`;

    it('decodes header, payload and times', () => {
      const r = parseJwt(token({ sub: '1', iat: 1700000000, exp: 1700003600 }), new Date(1700001000 * 1000));
      expect(r.alg).toBe('HS256');
      expect(JSON.parse(r.payload).sub).toBe('1');
      expect(r.times.map((t) => t.claim)).toEqual(['iat', 'exp']);
      expect(r.expired).toBe(false);
      expect(r.signature).toBe('c2ln');
    });
    it('flags an expired token and accepts a Bearer prefix', () => {
      expect(parseJwt('Bearer ' + token({ exp: 1 })).expired).toBe(true);
    });
    it('rejects malformed tokens', () => {
      expect(() => parseJwt('abc')).toThrow(/three parts/);
      expect(() => parseJwt('a.b.c')).toThrow();
      expect(() => parseJwt(`${b64url([1])}.${b64url({})}.x`)).toThrow(/objects/);
    });
  });
});
