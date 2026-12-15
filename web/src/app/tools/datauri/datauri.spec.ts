import { describe, expect, it } from 'vitest';
import { DataUriError, bytesToBase64, encodedSize, extOfMime, parseDataUri, percentBytes, sniffImage, snippet, svgTextUri, toDataUri } from './datauri';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const GIF = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), (c) => c.charCodeAt(0));

describe('sniffImage', () => {
  it('knows common formats', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(GIF)).toBe('image/gif');
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<?xml version="1.0"?>\n<!-- c -->\n<svg xmlns="x"/>'))).toBe('image/svg+xml');
    expect(sniffImage(new TextEncoder().encode('<html><svg></svg></html>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('hello'))).toBeNull();
  });
});

describe('parseDataUri', () => {
  it('round-trips a base64 data URI', () => {
    const uri = toDataUri('image/png', PNG);
    const d = parseDataUri(uri);
    expect(d.mime).toBe('image/png');
    expect(d.ext).toBe('png');
    expect(Array.from(d.bytes)).toEqual(Array.from(PNG));
  });
  it('takes the URI out of CSS and HTML, and ignores whitespace in the Base64', () => {
    const b = bytesToBase64(GIF);
    const spaced = b.slice(0, 10) + '\n  ' + b.slice(10);
    expect(parseDataUri(`<img src="data:image/gif;base64,${spaced.replace(/\s/g, '')}" alt="">`).mime).toBe('image/gif');
    expect(parseDataUri(`background: url('data:image/gif;base64,${b}');`).mime).toBe('image/gif');
    expect(parseDataUri(`data:image/gif;base64,${spaced}`).mime).toBe('image/gif');
  });
  it('accepts bare Base64 (also URL-safe, unpadded) by looking at the bytes', () => {
    expect(parseDataUri(bytesToBase64(GIF)).mime).toBe('image/gif');
    expect(parseDataUri(bytesToBase64(GIF).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')).mime).toBe('image/gif');
  });
  it('reads a text SVG data URI', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10z" fill="#f00"/></svg>';
    const d = parseDataUri(svgTextUri(svg));
    expect(d.mime).toBe('image/svg+xml');
    expect(new TextDecoder().decode(d.bytes)).toContain('fill=\'#f00\'');
  });
  it('trusts the bytes over the declared type', () => {
    const d = parseDataUri(`data:image/jpeg;base64,${bytesToBase64(PNG)}`);
    expect(d.mime).toBe('image/png');
    expect(d.declared).toBe('image/jpeg');
  });
  it('says what is wrong', () => {
    expect(() => parseDataUri('')).toThrow(/Paste/);
    expect(() => parseDataUri('data:text/html;base64,PGI+aGk8L2I+')).toThrow(/not an image/);
    expect(() => parseDataUri('data:image/png;base64,@@@')).toThrow(/valid Base64/);
    expect(() => parseDataUri('aGVsbG8=')).toThrow(DataUriError);
    expect(() => parseDataUri('data:image/png;base64,')).toThrow(DataUriError);
    expect(() => parseDataUri('x'.repeat(8_000_001))).toThrow(/too large/);
  });
  it('does not take quadratic time on repeated markers', () => {
    const t0 = performance.now();
    expect(() => parseDataUri('data:'.repeat(1_000_000))).toThrow(DataUriError);
    expect(performance.now() - t0).toBeLessThan(1500);
  });

  it('is not fooled by script content', () => {
    expect(() => parseDataUri('data:text/html,<script>alert(1)</script>')).toThrow(/not an image/);
  });
});

describe('output helpers', () => {
  it('writes snippets', () => {
    const uri = 'data:image/png;base64,AAAA';
    expect(snippet('uri', uri)).toBe(uri);
    expect(snippet('html', uri)).toBe('<img src="data:image/png;base64,AAAA" alt="">');
    expect(snippet('css', uri)).toBe('background-image: url("data:image/png;base64,AAAA");');
    expect(snippet('base64', uri)).toBe('AAAA');
    expect(snippet('html', 'data:image/svg+xml,<svg a="b"/>')).toContain('&quot;');
  });
  it('shortens SVG without breaking it', () => {
    const svg = '<svg a="1">\n  <rect fill="#fff"/>\n</svg>';
    expect(svgTextUri(svg)).toBe("data:image/svg+xml,%3Csvg a='1'%3E %3Crect fill='%23fff'/%3E %3C/svg%3E");
  });
  it('knows sizes and extensions', () => {
    expect(encodedSize(3)).toBe(4);
    expect(encodedSize(4)).toBe(8);
    expect(extOfMime('image/jpeg')).toBe('jpg');
    expect(extOfMime('text/plain')).toBe('bin');
  });
  it('encodes large inputs in chunks', () => {
    const big = new Uint8Array(300_000).fill(65);
    expect(atob(bytesToBase64(big)).length).toBe(300_000);
  });
});

describe('payload edge cases', () => {
  it('keeps binary bytes in percent-encoded payloads', () => {
    const d = parseDataUri('data:image/png,%89PNG%0D%0A%1A%0A%00%00');
    expect(d.mime).toBe('image/png');
    expect(Array.from(d.bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
  it('accepts unescaped % and quotes in SVG text', () => {
    const d = parseDataUri("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='100%' height='10'/>");
    expect(d.mime).toBe('image/svg+xml');
    expect(new TextDecoder().decode(d.bytes)).toContain("width='100%'");
  });
  it('percentBytes handles stray percent signs and non-ASCII text', () => {
    expect(Array.from(percentBytes('a%zz%41é'))).toEqual([97, 37, 122, 122, 65, 0xc3, 0xa9]);
  });
  it('does not take quadratic time on long runs of =', () => {
    const t0 = performance.now();
    expect(() => parseDataUri('data:image/png;base64,' + '='.repeat(300_000) + 'x')).toThrow(DataUriError);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
  it('reads parameters in any order, and an unquoted CSS url with spaces', () => {
    const b = bytesToBase64(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]));
    expect(parseDataUri(`data:image/gif;charset=utf-8;base64,${b}`).mime).toBe('image/gif');
    expect(parseDataUri("a{background:url(data:image/svg+xml,<svg width='1' height='1'/>)}").mime).toBe('image/svg+xml');
  });
});
