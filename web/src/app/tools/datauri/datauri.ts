/** Turning images into data URIs and back. Pure functions, no DOM. */

export class DataUriError extends Error {}

export const MAX_FILE = 5 * 1024 * 1024;
export const MAX_TEXT = 8_000_000;
/** Above this many characters a data URI makes a page or style sheet noticeably heavier. */
export const LARGE_URI = 100_000;

export interface Decoded { mime: string; bytes: Uint8Array; ext: string; declared: string | null }

const TYPES: readonly { mime: string; ext: string }[] = [
  { mime: 'image/png', ext: 'png' }, { mime: 'image/jpeg', ext: 'jpg' }, { mime: 'image/gif', ext: 'gif' }, { mime: 'image/webp', ext: 'webp' },
  { mime: 'image/svg+xml', ext: 'svg' }, { mime: 'image/bmp', ext: 'bmp' }, { mime: 'image/x-icon', ext: 'ico' }, { mime: 'image/avif', ext: 'avif' },
];

export const extOfMime = (mime: string): string => TYPES.find((t) => t.mime === mime)?.ext ?? 'bin';
const normMime = (m: string): string => { const l = m.toLowerCase().trim(); return l === 'image/jpg' ? 'image/jpeg' : l === 'image/vnd.microsoft.icon' ? 'image/x-icon' : l; };
export const isImageMime = (mime: string): boolean => TYPES.some((t) => t.mime === normMime(mime));

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Looks at the first bytes to say what kind of image this is. */
export function sniffImage(b: Uint8Array): string | null {
  if (b.length >= 8 && startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (b.length >= 3 && startsWith(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (b.length >= 6 && startsWith(b, [0x47, 0x49, 0x46, 0x38]) && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) return 'image/gif';
  if (b.length >= 12 && startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b.length >= 4 && startsWith(b, [0, 0, 1, 0])) return 'image/x-icon';
  if (b.length >= 12 && startsWith(b, [0x66, 0x74, 0x79, 0x70], 4) && /^(avif|avis)$/.test(String.fromCharCode(b[8], b[9], b[10], b[11]))) return 'image/avif';
  const head = new TextDecoder().decode(b.subarray(0, 512)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  let clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  let end = clean.length;
  while (end > 0 && clean[end - 1] === '=') end--; // a loop: a regex for trailing = is quadratic on long runs
  clean = clean.slice(0, end);
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) throw new DataUriError('This is not valid Base64.');
  if (clean.length % 4 === 1) throw new DataUriError('This is not valid Base64.');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Pulls the data URI out of what was pasted: a bare URI, CSS url(...), an HTML attribute, or just the Base64. */
function extract(text: string): string {
  const t = text.trim();
  if (/^data:/i.test(t)) return t;
  let i = -1;
  const low = t.toLowerCase();
  for (let from = low.indexOf('data:'); from >= 0; from = low.indexOf('data:', from + 5)) {
    if (/^data:[^\s"'()<>,;]{0,100}[;,]/i.test(t.slice(from, from + 120))) { i = from; break; }
  }
  if (i < 0) return t;
  const q = i > 0 ? t[i - 1] : '';
  const rest = t.slice(i);
  if (q === '"' || q === "'") { const end = rest.indexOf(q); return end < 0 ? rest : rest.slice(0, end); }
  if (/url\(\s*$/i.test(t.slice(Math.max(0, i - 8), i))) { const end = rest.indexOf(')'); return end < 0 ? rest : rest.slice(0, end); }
  const m = /^[^\s"'()<>]*/.exec(rest);
  return m ? m[0] : rest;
}

/** Reads a data URI (or a bare Base64 image) into bytes and a type. */
export function parseDataUri(text: string): Decoded {
  if (text.length > MAX_TEXT) throw new DataUriError('That is too large for this page.');
  const t = text.trim();
  if (!t) throw new DataUriError('Paste a data URI or Base64 text.');
  const s = extract(t);
  let declared: string | null = null;
  let bytes: Uint8Array;
  const m = /^data:([^,;]*)((?:;[^,;]*)*),([\s\S]*)$/i.exec(s);
  if (m) {
    declared = normMime(m[1] || 'text/plain');
    const isB64 = /;base64$/i.test(m[2]) || /;base64;/i.test(m[2]);
    const payload = m[3];
    if (isB64) bytes = base64ToBytes(decodeURIComponentSafe(payload));
    else {
      bytes = percentBytes(payload);
    }
  } else {
    bytes = base64ToBytes(s.replace(/^base64,/i, ''));
  }
  if (!bytes.length) throw new DataUriError('The data is empty.');
  const sniffed = sniffImage(bytes);
  if (!sniffed) {
    if (declared && !isImageMime(declared)) throw new DataUriError('This is not an image.');
    throw new DataUriError('This does not look like an image that browsers can show.');
  }
  return { mime: sniffed, bytes, ext: extOfMime(sniffed), declared };
}

/** Percent escapes become bytes directly (so binary data survives); a stray % stays as it is, like browsers do. */
export function percentBytes(s: string): Uint8Array {
  const out: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '%' && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; continue; }
    const cp = s.codePointAt(i)!;
    if (cp > 0xffff) i++;
    for (const b of enc.encode(String.fromCodePoint(cp))) out.push(b);
  }
  return Uint8Array.from(out);
}

const decodeURIComponentSafe = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

export function toDataUri(mime: string, bytes: Uint8Array): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

/** A shorter data URI for an SVG: plain text with only the characters that must be escaped. */
export function svgTextUri(svg: string): string {
  const body = svg.replace(/^﻿/, '').trim().replace(/\s+/g, ' ').replace(/"/g, "'")
    .replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/[\u0000-\u001f\u007f]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'));
  return `data:image/svg+xml,${body}`;
}

export type Snippet = 'uri' | 'html' | 'css' | 'base64';
export const SNIPPETS: readonly Snippet[] = ['uri', 'html', 'css', 'base64'];

export function snippet(kind: Snippet, uri: string): string {
  const base64 = uri.slice(uri.indexOf(',') + 1);
  switch (kind) {
    case 'uri': return uri;
    case 'html': return `<img src="${uri.replace(/"/g, '&quot;')}" alt="">`;
    case 'css': return `background-image: url("${uri.replace(/"/g, '\\"')}");`;
    case 'base64': return /;base64,/.test(uri) ? base64 : uri;
  }
}

export const encodedSize = (rawBytes: number): number => Math.ceil(rawBytes / 3) * 4;
