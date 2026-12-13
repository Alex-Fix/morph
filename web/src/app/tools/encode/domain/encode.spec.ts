import { describe, expect, it } from 'vitest';
import { convert, EncodeError, fromHex, htmlEscape, htmlUnescape, toHex, unicodeEscape, unicodeUnescape, urlDecode, urlEncode } from './encode';

describe('url', () => {
  it('round-trips', () => {
    expect(urlEncode('a b&c=ü')).toBe('a%20b%26c%3D%C3%BC');
    expect(urlDecode('a%20b%26c%3D%C3%BC')).toBe('a b&c=ü');
    expect(urlDecode('a+b')).toBe('a b');
  });
  it('rejects bad input', () => {
    expect(() => urlDecode('%E0%A4%A')).toThrow(EncodeError);
    expect(() => urlEncode('\ud800')).toThrow(EncodeError);
  });
});

describe('html', () => {
  it('escapes and unescapes', () => {
    expect(htmlEscape(`<a href="x">Tom & 'Jerry'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;');
    expect(htmlUnescape('&lt;b&gt; &amp;amp; &#65; &#x1F600; &copy; &bogus;')).toBe('<b> &amp; A 😀 © &bogus;');
  });
  it('ignores inherited object names', () => expect(htmlUnescape('&constructor; &toString;')).toBe('&constructor; &toString;'));
  it('does not decode twice', () => expect(htmlUnescape('&amp;lt;')).toBe('&lt;'));
  it('leaves invalid code points', () => expect(htmlUnescape('&#0; &#xD800; &#99999999;')).toBe('&#0; &#xD800; &#99999999;'));
});

describe('unicode', () => {
  it('escapes non-ASCII', () => {
    expect(unicodeEscape('héllo 😀\n')).toBe('h\\u00e9llo \\ud83d\\ude00\n');
    expect(unicodeUnescape('h\\u00e9llo \\ud83d\\ude00 \\u{1F600}')).toBe('héllo 😀 😀');
  });
});

describe('hex', () => {
  it('round-trips UTF-8', () => {
    expect(toHex('Hé')).toBe('48 c3 a9');
    expect(fromHex('48 c3 a9')).toBe('Hé');
    expect(fromHex('0x48,0x65')).toBe('He');
  });
  it('rejects bad hex', () => {
    expect(() => fromHex('4')).toThrow(EncodeError);
    expect(() => fromHex('zz')).toThrow(EncodeError);
    expect(() => fromHex('ff')).toThrow(EncodeError);
  });
  it('dispatches', () => expect(convert('hex', 'encode', 'A')).toBe('41'));
});
