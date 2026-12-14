import { describe, expect, it } from 'vitest';
import { buildIco, centeredCrop, clampRect, fitLimit, turnedSize } from './edit';

describe('geometry', () => {
  it('swaps size on odd turns', () => {
    expect(turnedSize(400, 300, 1)).toEqual({ w: 300, h: 400 });
    expect(turnedSize(400, 300, 2)).toEqual({ w: 400, h: 300 });
  });
  it('clamps rectangles into the image', () => {
    expect(clampRect({ x: -5, y: 90, w: 500, h: 50 }, 100, 100)).toEqual({ x: 0, y: 50, w: 100, h: 50 });
    expect(clampRect({ x: NaN, y: 0, w: 0, h: 0 }, 10, 10)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it('centers a crop of the chosen ratio', () => {
    expect(centeredCrop(400, 300, '1:1')).toEqual({ x: 50, y: 0, w: 300, h: 300 });
    expect(centeredCrop(300, 400, '16:9')).toEqual({ x: 0, y: 116, w: 300, h: 169 });
    expect(centeredCrop(400, 300, 'free')).toEqual({ x: 0, y: 0, w: 400, h: 300 });
  });
  it('scales big images into the limit', () => {
    expect(fitLimit(4000, 3000).scaled).toBe(false);
    const r = fitLimit(8064, 6048);
    expect(r.scaled).toBe(true);
    expect(r.w * r.h).toBeLessThanOrEqual(16_000_000);
  });
});

describe('ico', () => {
  it('writes a valid directory', () => {
    const ico = buildIco([{ size: 16, png: new Uint8Array([1, 2, 3]) }, { size: 256, png: new Uint8Array([4, 5]) }]);
    const v = new DataView(ico.buffer);
    expect(v.getUint16(2, true)).toBe(1);
    expect(v.getUint16(4, true)).toBe(2);
    expect(ico[6]).toBe(16);
    expect(ico[6 + 16]).toBe(0);
    expect(v.getUint32(6 + 8, true)).toBe(3);
    expect(v.getUint32(6 + 12, true)).toBe(38);
    expect(Array.from(ico.slice(38))).toEqual([1, 2, 3, 4, 5]);
  });
});
