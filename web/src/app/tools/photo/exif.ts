import { readIptc, readXmp } from './meta';

/** Reads the hidden camera and location details of a JPEG (EXIF). Pure and defensive: bad data gives fewer items, never an error. */

export interface ExifItem { label: string; value: string; /** Details that can identify a person or place. */ sensitive: boolean; /** Where it was found, when not in the EXIF block. */ source?: 'XMP' | 'IPTC' }
export interface ExifInfo { items: ExifItem[]; gps: { lat: number; lon: number } | null }

const MAX_ENTRIES = 256;
const MAX_TEXT = 200;
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

class Reader {
  constructor(readonly v: DataView, readonly base: number, readonly le: boolean) {}
  u16(o: number): number { return this.v.getUint16(this.base + o, this.le); }
  u32(o: number): number { return this.v.getUint32(this.base + o, this.le); }
  ok(o: number, n: number): boolean { return o >= 0 && n >= 0 && this.base + o + n <= this.v.byteLength; }
}

interface Entry { tag: number; type: number; count: number; /** Offset of the value inside the TIFF block. */ at: number }

function entries(r: Reader, ifd: number): Entry[] {
  if (!r.ok(ifd, 2)) return [];
  const n = Math.min(r.u16(ifd), MAX_ENTRIES);
  const out: Entry[] = [];
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (!r.ok(e, 12)) break;
    const type = r.u16(e + 2), count = r.u32(e + 4);
    const size = (TYPE_SIZE[type] ?? 0) * count;
    if (size === 0 || size > 1_000_000) continue;
    const at = size <= 4 ? e + 8 : r.u32(e + 8);
    if (!r.ok(at, size)) continue;
    out.push({ tag: r.u16(e), type, count, at });
  }
  return out;
}

// Control, bidirectional and zero-width characters are dropped, so a value cannot disguise itself on screen.
const clean = (s: string) => s.slice(0, MAX_TEXT * 2).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

function text(r: Reader, e: Entry): string {
  const bytes = new Uint8Array(r.v.buffer, r.v.byteOffset + r.base + e.at, e.count);
  // Older cameras write Latin-1 or Windows-1252 rather than UTF-8.
  let t = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(bytes);
  return clean(t);
}
const num = (r: Reader, e: Entry, i = 0): number | null => {
  const s = TYPE_SIZE[e.type];
  if (i >= e.count) return null;
  const o = e.at + i * s;
  switch (e.type) {
    case 1: case 7: return r.v.getUint8(r.base + o);
    case 3: return r.u16(o);
    case 4: return r.u32(o);
    case 5: { const d = r.u32(o + 4); return d === 0 ? null : r.u32(o) / d; }
    case 9: return r.v.getInt32(r.base + o, r.le);
    case 10: { const d = r.v.getInt32(r.base + o + 4, r.le); return d === 0 ? null : r.v.getInt32(r.base + o, r.le) / d; }
    case 11: return r.v.getFloat32(r.base + o, r.le);
    case 12: return r.v.getFloat64(r.base + o, r.le);
    default: return null;
  }
};

const ORIENTATION = ['', 'Normal', 'Mirrored', 'Rotated 180°', 'Flipped vertically', 'Mirrored, rotated 90°', 'Rotated 90° clockwise', 'Mirrored, rotated 270°', 'Rotated 270° clockwise'];

function dms(r: Reader, e: Entry | undefined, ref: string | undefined): number | null {
  if (!e || e.count < 3) return null;
  const [d, m, s] = [num(r, e, 0), num(r, e, 1), num(r, e, 2)];
  if (d === null || m === null || s === null) return null;
  // Without a clear hemisphere the position would be a guess, so it is left out.
  const hemi = ref?.trim().toUpperCase();
  if (hemi !== 'N' && hemi !== 'S' && hemi !== 'E' && hemi !== 'W') return null;
  const v = d + m / 60 + s / 3600;
  return hemi === 'S' || hemi === 'W' ? -v : v;
}

/** Finds the EXIF block of a JPEG, or null. Only the first 128 KB are needed. */
function exifBlock(buf: ArrayBuffer): DataView | null {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let p = 2;
  while (p + 4 <= v.byteLength) {
    if (v.getUint8(p) !== 0xff) return null;
    const marker = v.getUint8(p + 1);
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0xff) { p++; continue; }
    const len = v.getUint16(p + 2);
    if (len < 2) return null;
    if (marker === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966 && v.getUint16(p + 8) === 0) {
      const end = Math.min(v.byteLength, p + 2 + len);
      return new DataView(buf, p + 10, Math.max(0, end - (p + 10)));
    }
    p += 2 + len;
  }
  return null;
}

function readExifOnly(buf: ArrayBuffer): ExifInfo {
  const none: ExifInfo = { items: [], gps: null };
  try {
    const tiff = exifBlock(buf);
    if (!tiff || tiff.byteLength < 8) return none;
    const order = tiff.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return none;
    const r = new Reader(tiff, 0, order === 0x4949);
    if (r.u16(2) !== 42) return none;
    const items: ExifItem[] = [];
    const add = (label: string, value: string | number | null, sensitive = false) => {
      if (value !== null && value !== '' && !(typeof value === 'number' && !Number.isFinite(value))) items.push({ label, value: String(value), sensitive });
    };
    const ifd0 = entries(r, r.u32(4));
    const find = (list: Entry[], tag: number) => list.find((e) => e.tag === tag);
    const str = (list: Entry[], tag: number) => { const e = find(list, tag); return e && e.type === 2 ? text(r, e) : null; };
    const n = (list: Entry[], tag: number) => { const e = find(list, tag); return e ? num(r, e) : null; };

    add('Camera maker', str(ifd0, 0x010f));
    add('Camera model', str(ifd0, 0x0110));
    add('Software', str(ifd0, 0x0131));
    const o = n(ifd0, 0x0112);
    if (o !== null && ORIENTATION[o]) add('Orientation', ORIENTATION[o]);
    add('Description', str(ifd0, 0x010e), true);
    add('Artist', str(ifd0, 0x013b), true);
    add('Copyright', str(ifd0, 0x8298), true);
    add('Date', str(ifd0, 0x0132), true);

    const exifPtr = n(ifd0, 0x8769);
    if (exifPtr) {
      const ex = entries(r, exifPtr);
      add('Taken', str(ex, 0x9003), true);
      add('Lens', str(ex, 0xa434));
      const f = n(ex, 0x829d); add('Aperture', f !== null ? `f/${Number(f.toFixed(1))}` : null);
      const t = n(ex, 0x829a); add('Exposure', t !== null && t > 0 ? (t >= 1 ? `${Number(t.toFixed(1))} s` : `1/${Math.round(1 / t)} s`) : null);
      add('ISO', n(ex, 0x8827));
      const fl = n(ex, 0x920a); add('Focal length', fl !== null ? `${Number(fl.toFixed(1))} mm` : null);
      add('Owner name', str(ex, 0xa430), true);
      add('Camera serial number', str(ex, 0xa431), true);
      add('Lens serial number', str(ex, 0xa435), true);
    }

    let gps: ExifInfo['gps'] = null;
    const gpsPtr = n(ifd0, 0x8825);
    if (gpsPtr) {
      const g = entries(r, gpsPtr);
      const lat = dms(r, find(g, 0x0002), str(g, 0x0001) ?? undefined);
      const lon = dms(r, find(g, 0x0004), str(g, 0x0003) ?? undefined);
      // 0, 0 is what some cameras write when they have no fix.
      if (lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) {
        gps = { lat, lon };
        add('Location', `${lat.toFixed(5)}, ${lon.toFixed(5)}`, true);
        const alt = n(g, 0x0006);
        if (alt !== null) add('Altitude', `${Math.round(n(g, 0x0005) === 1 ? -alt : alt)} m`, true);
      }
    }
    return { items, gps };
  } catch {
    return none;
  }
}

/** Fields that hold the same fact in EXIF, XMP and IPTC. */
const SAME: Record<string, string> = { Artist: 'author', Creator: 'author', Photographer: 'author', Rights: 'rights', Copyright: 'rights', Caption: 'description', Description: 'description' };

/** EXIF plus the XMP and IPTC details of a JPEG. */
export function readExif(buf: ArrayBuffer): ExifInfo {
  const base = readExifOnly(buf);
  const have = new Set<string>();
  const items: ExifItem[] = [];
  for (const i of [...base.items, ...readIptc(buf), ...readXmp(buf)]) {
    const key = `${SAME[i.label] ?? i.label}\u0000${i.value}`; // the same detail written in two places is shown once
    if (!have.has(key)) { have.add(key); items.push(i); }
  }
  return { items, gps: base.gps };
}
