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

/** A JPEG without what cameras and editors store next to the picture: place, date, camera, author. Colour information stays. */
export function cleanJpeg(b: Uint8Array): Uint8Array {
  const keep: [number, number][] = [];
  let from = 0;
  for (const s of segments(b)) {
    const extra = (s.marker >= 0xe1 && s.marker <= 0xef && s.marker !== 0xe2 && s.marker !== 0xee) || s.marker === 0xfe;
    if (!extra) continue;
    keep.push([from, s.start]);
    from = s.end;
  }
  if (from === 0) return b;
  keep.push([from, b.length]);
  const out = new Uint8Array(keep.reduce((n, [a, z]) => n + z - a, 0));
  let at = 0;
  for (const [a, z] of keep) { out.set(b.subarray(a, z), at); at += z - a; }
  return out;
}
