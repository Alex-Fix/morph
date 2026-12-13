export class EncodeError extends Error {}

export type Kind = 'url' | 'html' | 'unicode' | 'hex';
export type Direction = 'encode' | 'decode';

export function urlEncode(s: string): string {
  try {
    return encodeURIComponent(s);
  } catch {
    throw new EncodeError('This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.');
  }
}

export function urlDecode(s: string): string {
  try {
    // Form-style input uses "+" for a space.
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    throw new EncodeError('This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).');
  }
}

const HTML_OUT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const htmlEscape = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_OUT[c]);

const NAMED = new Map<string, string>(Object.entries({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', hellip: '…', mdash: '—', ndash: '–', euro: '€', pound: '£', yen: '¥', cent: '¢', laquo: '«', raquo: '»', times: '×', deg: '°' }));

export function htmlUnescape(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : m;
    }
    return NAMED.get(e) ?? NAMED.get(e.toLowerCase()) ?? m;
  });
}

export const unicodeEscape = (s: string) =>
  s.replace(/[^\x20-\x7e\n\r\t]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export function unicodeUnescape(s: string): string {
  return s.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})/g, (m, a?: string, b?: string) => {
    const n = parseInt((a ?? b)!, 16);
    return n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

export const toHex = (s: string) =>
  Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join(' ');

export function fromHex(s: string): string {
  const clean = s.split(/[\s,:-]+/).map((t) => t.replace(/^0x/i, '')).join('');
  if (clean === '') return '';
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new EncodeError('Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".');
  }
  const bytes = Uint8Array.from(clean.match(/../g)!, (h) => parseInt(h, 16));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new EncodeError('These bytes are not valid UTF-8 text.');
  }
}

export function convert(kind: Kind, dir: Direction, input: string): string {
  switch (kind) {
    case 'url': return dir === 'encode' ? urlEncode(input) : urlDecode(input);
    case 'html': return dir === 'encode' ? htmlEscape(input) : htmlUnescape(input);
    case 'unicode': return dir === 'encode' ? unicodeEscape(input) : unicodeUnescape(input);
    case 'hex': return dir === 'encode' ? toHex(input) : fromHex(input);
  }
}
