import { describe, expect, it } from 'vitest';
import { readExif } from './exif';

/** Builds a tiny little-endian JPEG with the given IFD0 / Exif / GPS entries. */
type E = { tag: number; type: number; count: number; value: number[] | string };
function jpeg(ifd0: E[], exif: E[] = [], gps: E[] = []): ArrayBuffer {
  const parts: number[] = [];
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  // layout: header(8) | ifd0 | exif ifd | gps ifd | data area
  const sizeOf = (l: E[]) => 2 + l.length * 12 + 4;
  const withPtrs = [...ifd0];
  const ifd0Off = 8;
  const exifOff = ifd0Off + sizeOf(ifd0) + (exif.length ? 12 : 0) + (gps.length ? 12 : 0);
  const gpsOff = exifOff + (exif.length ? sizeOf(exif) : 0);
  let dataOff = gpsOff + (gps.length ? sizeOf(gps) : 0);
  const data: number[] = [];
  const enc = (l: E[], base: number): number[] => {
    const out = [...u16(l.length)];
    for (const e of l) {
      let bytes: number[];
      if (typeof e.value === 'string') bytes = [...new TextEncoder().encode(e.value), 0];
      else if (e.type === 3) bytes = e.value.flatMap(u16);
      else if (e.type === 12) bytes = e.value;
      else bytes = e.value.flatMap(u32);
      const count = typeof e.value === 'string' ? bytes.length : e.count;
      out.push(...u16(e.tag), ...u16(e.type), ...u32(count));
      if (bytes.length <= 4) out.push(...bytes, ...Array(4 - bytes.length).fill(0));
      else { out.push(...u32(dataOff + data.length)); data.push(...bytes); }
    }
    out.push(0, 0, 0, 0);
    void base;
    return out;
  };
  const ptrs: E[] = [];
  if (exif.length) ptrs.push({ tag: 0x8769, type: 4, count: 1, value: [exifOff] });
  if (gps.length) ptrs.push({ tag: 0x8825, type: 4, count: 1, value: [gpsOff] });
  const all = [...withPtrs, ...ptrs].sort((a, b) => a.tag - b.tag);
  const body = [...enc(all, 0), ...(exif.length ? enc(exif, 0) : []), ...(gps.length ? enc(gps, 0) : []), ...data];
  const tiff = [0x49, 0x49, 42, 0, ...u32(8), ...body];
  void parts;
  const app1 = [...[0x45, 0x78, 0x69, 0x66, 0, 0], ...tiff];
  const len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...app1, 0xff, 0xd9]).buffer;
}
const rat = (n: number, d = 1) => [n, d];

describe('readExif', () => {
  it('reads camera, settings and a sensitive date', () => {
    const r = readExif(jpeg(
      [{ tag: 0x010f, type: 2, count: 0, value: 'ACME' }, { tag: 0x0110, type: 2, count: 0, value: 'Cam 3000' }, { tag: 0x0112, type: 3, count: 1, value: [6] }],
      [{ tag: 0x829d, type: 5, count: 1, value: rat(28, 10) }, { tag: 0x8827, type: 3, count: 1, value: [400] }, { tag: 0x9003, type: 2, count: 0, value: '2026:12:13 10:30:00' }],
    ));
    const by = Object.fromEntries(r.items.map((i) => [i.label, i]));
    expect(by['Camera maker'].value).toBe('ACME');
    expect(by['Camera model'].value).toBe('Cam 3000');
    expect(by['Orientation'].value).toBe('Rotated 90° clockwise');
    expect(by['Aperture'].value).toBe('f/2.8');
    expect(by['ISO'].value).toBe('400');
    expect(by['Taken'].sensitive).toBe(true);
    expect(by['Camera maker'].sensitive).toBe(false);
    expect(r.gps).toBeNull();
  });
  it('reads values stored as DOUBLE, which some tools write', () => {
    const dv = new DataView(new ArrayBuffer(8));
    dv.setFloat64(0, 2.8, true);
    const r = readExif(jpeg([], [{ tag: 0x829d, type: 12, count: 1, value: Array.from(new Uint8Array(dv.buffer)) }]));
    expect(r.items.find((i) => i.label === 'Aperture')?.value).toBe('f/2.8');
  });
  it('reads GPS and marks it sensitive', () => {
    const r = readExif(jpeg([], [], [
      { tag: 1, type: 2, count: 0, value: 'N' }, { tag: 2, type: 5, count: 3, value: [51, 1, 30, 1, 0, 1] },
      { tag: 3, type: 2, count: 0, value: 'W' }, { tag: 4, type: 5, count: 3, value: [0, 1, 7, 1, 30, 1] },
    ]));
    expect(r.gps?.lat).toBeCloseTo(51.5, 5);
    expect(r.gps?.lon).toBeCloseTo(-(7.5 / 60), 5);
    expect(r.items.find((i) => i.label === 'Location')?.sensitive).toBe(true);
  });
  it('handles south and east, below sea level, missing hemispheres and 0,0', () => {
    const base = (latRef: string, lonRef: string): E[] => [
      { tag: 1, type: 2, count: 0, value: latRef }, { tag: 2, type: 5, count: 3, value: [10, 1, 30, 1, 0, 1] },
      { tag: 3, type: 2, count: 0, value: lonRef }, { tag: 4, type: 5, count: 3, value: [20, 1, 0, 1, 0, 1] },
    ];
    const se = readExif(jpeg([], [], base('S', 'E')));
    expect(se.gps?.lat).toBeCloseTo(-10.5, 5);
    expect(se.gps?.lon).toBeCloseTo(20, 5);
    expect(readExif(jpeg([], [], base('', 'E'))).gps).toBeNull();
    const dead = readExif(jpeg([], [], [...base('N', 'E'), { tag: 5, type: 1, count: 1, value: [1] }, { tag: 6, type: 5, count: 1, value: [400, 1] }]));
    expect(dead.items.find((i) => i.label === 'Altitude')?.value).toBe('-400 m');
    const zero = readExif(jpeg([], [], [
      { tag: 1, type: 2, count: 0, value: 'N' }, { tag: 2, type: 5, count: 3, value: [0, 1, 0, 1, 0, 1] },
      { tag: 3, type: 2, count: 0, value: 'E' }, { tag: 4, type: 5, count: 3, value: [0, 1, 0, 1, 0, 1] },
    ]));
    expect(zero.gps).toBeNull();
  });
  it('reads Latin-1 text and drops hidden direction marks', () => {
    const r = readExif(jpeg([{ tag: 0x013b, type: 2, count: 0, value: 'x' }]));
    expect(r.items[0].value).toBe('x');
    const buf = new Uint8Array(jpeg([{ tag: 0x013b, type: 2, count: 0, value: 'Mxller' }]));
    const at = buf.findIndex((b, i) => b === 0x4d && buf[i + 1] === 0x78);
    buf[at + 1] = 0xfc; // u with diaeresis in Latin-1
    expect(readExif(buf.buffer).items[0].value).toBe('Müller');
    expect(readExif(jpeg([{ tag: 0x013b, type: 2, count: 0, value: 'a\u202Eb\u200Bc' }])).items[0].value).toBe('a b c');
  });
  it('returns nothing for other files and broken data', () => {
    expect(readExif(new Uint8Array([1, 2, 3, 4, 5]).buffer)).toEqual({ items: [], gps: null });
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer).items).toEqual([]);
    const good = new Uint8Array(jpeg([{ tag: 0x010f, type: 2, count: 0, value: 'ACME' }]));
    expect(() => readExif(good.slice(0, 30).buffer)).not.toThrow();
    const noisy = good.slice();
    for (let i = 12; i < noisy.length; i += 3) noisy[i] = 0xff;
    expect(() => readExif(noisy.buffer)).not.toThrow();
  });
  it('strips control characters from text', () => {
    const r = readExif(jpeg([{ tag: 0x010f, type: 2, count: 0, value: 'AC\u0001ME\n<b>' }]));
    expect(r.items[0].value).toBe('AC ME <b>');
  });
});
