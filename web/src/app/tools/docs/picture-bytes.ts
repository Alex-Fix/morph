/** Reads and cleans PNG and JPEG files. Pure: only bytes in and bytes out. */
export type PictureType = 'png' | 'jpeg';
export interface PictureInfo { type: PictureType; w: number; h: number }

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Kind and size in pixels, from the bytes themselves; the name and the type in the document can be wrong. Null for anything else. */
export function readPicture(b: Uint8Array): PictureInfo | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 33 && PNG.every((x, i) => b[i] === x)) return size('png', v.getUint32(16), v.getUint32(20));
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (const s of segments(b)) {
    // Start of frame: every coding except the ones pdf-lib and most readers cannot show (lossless, arithmetic).
    if (s.marker >= 0xc0 && s.marker <= 0xc2 && s.end - s.start >= 11) return size('jpeg', v.getUint16(s.start + 7), v.getUint16(s.start + 5));
  }
  return null;
}

const size = (type: PictureType, w: number, h: number): PictureInfo | null => (w > 0 && h > 0 ? { type, w, h } : null);

/** The marker segments before the picture data. `start` is the 0xFF byte, `end` the first byte after the segment. */
function* segments(b: Uint8Array): Generator<{ marker: number; start: number; end: number }> {
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1];
    if (marker === 0xff) { p++; continue; } // padding
    if (marker === 0xda || marker === 0xd9) return;
    const end = p + 2 + ((b[p + 2] << 8) | b[p + 3]);
    if (end > b.length || end < p + 4) return;
    yield { marker, start: p, end };
    p = end;
  }
}

const startsWith = (b: Uint8Array, at: number, end: number, text: string) => at + text.length <= end && Array.from(text).every((c, i) => b[at + i] === c.charCodeAt(0));

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/**
 * A JPEG with only what is needed to show it: no place, date, camera, author, small preview or second picture, and nothing after its end.
 * Everything is left out unless it is known to be needed. Null when there is no picture in it.
 */
export function cleanJpeg(b: Uint8Array): Uint8Array | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let scans = 0;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1];
    if (marker === 0xff) { p++; continue; }
    // Tables, frames and scans. The end, a new start or anything unknown ends the picture.
    if (marker < 0xc0 || (marker > 0xef && marker !== 0xfe) || (marker >= 0xd0 && marker <= 0xd9)) break;
    const end = p + 2 + ((b[p + 2] << 8) | b[p + 3]);
    if (end > b.length || end < p + 4) break;
    const data = p + 4;
    if (marker === 0xe0) {
      // Without the small preview that can follow: it may show the picture as it was before it was edited.
      if (startsWith(b, data, end, 'JFIF\0') && end - data >= 14) parts.push(Uint8Array.of(0xff, 0xe0, 0, 16, ...b.subarray(data, data + 12), 0, 0));
    } else if (marker === 0xe2) {
      if (startsWith(b, data, end, 'ICC_PROFILE\0')) parts.push(b.subarray(p, end));
    } else if (marker === 0xee) {
      if (startsWith(b, data, end, 'Adobe') && end - data >= 12) parts.push(Uint8Array.of(0xff, 0xee, 0, 14, ...b.subarray(data, data + 12))); // how the colours are stored
    } else if (marker < 0xe0) parts.push(b.subarray(p, end));
    p = end;
    if (marker !== 0xda) continue;
    scans++;
    // The data of the scan ends at the first marker that is not part of it.
    while (p < b.length && !(b[p] === 0xff && p + 1 < b.length && b[p + 1] !== 0 && b[p + 1] !== 0xff && !(b[p + 1] >= 0xd0 && b[p + 1] <= 0xd7))) p++;
    parts.push(b.subarray(end, p));
  }
  return scans ? join([...parts, Uint8Array.of(0xff, 0xd9)]) : null;
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB']);
/** A PNG with only its first picture: no other frames, texts, dates or location. Null when it is broken. */
export function cleanPng(b: Uint8Array): Uint8Array | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  for (let p = 8; p + 12 <= b.length;) {
    const end = p + 12 + v.getUint32(p);
    if (end > b.length) return null;
    const type = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (PNG_KEEP.has(type)) parts.push(b.subarray(p, end));
    if (type === 'IEND') return join(parts);
    p = end;
  }
  return null;
}
