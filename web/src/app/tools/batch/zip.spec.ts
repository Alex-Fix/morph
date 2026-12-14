import { describe, expect, it } from 'vitest';
import { buildZip, crc32, uniqueNames, ZipError } from './zip';

describe('crc32', () => {
  it('matches known values', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });
});

describe('uniqueNames', () => {
  it('removes path characters and avoids clashes', () => {
    expect(uniqueNames(['a.png', 'A.png', '../x/y.jpg', '', 'a.png'])).toEqual(['a.png', 'A (2).png', '_x_y.jpg', 'file', 'a (3).png']);
  });
});

describe('buildZip', () => {
  it('writes a readable archive structure', async () => {
    const blob = buildZip([{ name: 'a.txt', data: new TextEncoder().encode('hello') }, { name: 'é.txt', data: new Uint8Array([1, 2, 3]) }], new Date(2024, 4, 6, 7, 8, 10));
    const b = new Uint8Array(await blob.arrayBuffer());
    const v = new DataView(b.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const eocd = b.length - 22;
    expect(v.getUint32(eocd, true)).toBe(0x06054b50);
    expect(v.getUint16(eocd + 10, true)).toBe(2);
    const cdOffset = v.getUint32(eocd + 16, true);
    expect(v.getUint32(cdOffset, true)).toBe(0x02014b50);
    expect(v.getUint32(cdOffset + 16, true)).toBe(crc32(new TextEncoder().encode('hello')));
    expect(new TextDecoder().decode(b.slice(30, 35))).toBe('a.txt');
    expect(new TextDecoder().decode(b.slice(35, 40))).toBe('hello');
  });
  it('rejects an empty list', () => expect(() => buildZip([])).toThrow(ZipError));
});

describe('uniqueNames hardening', () => {
  it('handles reserved names, trailing dots, bidi marks and long names', () => {
    const [a, b, c, d] = uniqueNames(['CON.png', 'photo .png', 'a‮txt.png', 'x'.repeat(500) + '.jpg']);
    expect(a).toBe('_CON.png');
    expect(b).toBe('photo.png');
    expect(c).toBe('a_txt.png');
    expect(d.length).toBeLessThanOrEqual(104);
  });
});
