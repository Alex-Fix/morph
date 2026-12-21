import { describe, expect, it } from 'vitest';
import { blurRadius, blurRgba, compose, parseHexColor, toHex } from './bg-compose';

const px = (...p: number[][]) => Uint8ClampedArray.from(p.flat());

describe('colors', () => {
  it('parses hex colors', () => {
    expect(parseHexColor('#ff8000')).toEqual([255, 128, 0]);
    expect(parseHexColor('0af')).toEqual([0, 170, 255]);
    expect(parseHexColor('#12')).toBeNull();
    expect(parseHexColor('red')).toBeNull();
    expect(toHex([255, 128, 0])).toBe('#ff8000');
  });
});

describe('compose over transparency', () => {
  it('uses the mask as the alpha channel and zeroes removed pixels', () => {
    const src = px([10, 20, 30, 255], [40, 50, 60, 255], [70, 80, 90, 255]);
    const out = compose(src, Uint8Array.from([255, 128, 0]), 3, 1, { kind: 'transparent' });
    expect(Array.from(out)).toEqual([10, 20, 30, 255, 40, 50, 60, 128, 0, 0, 0, 0]);
  });
  it('keeps a see-through source see-through', () => {
    const out = compose(px([1, 2, 3, 100]), Uint8Array.of(255), 1, 1, { kind: 'transparent' });
    expect(out[3]).toBe(100);
  });
  it('does not change the source', () => {
    const src = px([10, 20, 30, 255]);
    compose(src, Uint8Array.of(0), 1, 1, { kind: 'transparent' });
    expect(Array.from(src)).toEqual([10, 20, 30, 255]);
  });
  it('refuses a mask that does not fit', () => {
    expect(() => compose(px([0, 0, 0, 255]), new Uint8Array(0), 1, 1, { kind: 'transparent' })).toThrow(RangeError);
  });
});

describe('compose over a color', () => {
  it('shows the color where removed, the picture where kept, a mix between', () => {
    const src = px([200, 0, 0, 255], [200, 0, 0, 255], [200, 0, 0, 255]);
    const out = compose(src, Uint8Array.from([255, 0, 51]), 3, 1, { kind: 'color', rgb: [0, 100, 255] });
    expect(Array.from(out.slice(0, 4))).toEqual([200, 0, 0, 255]);
    expect(Array.from(out.slice(4, 8))).toEqual([0, 100, 255, 255]);
    expect(Array.from(out.slice(8, 12))).toEqual([40, 80, 204, 255]);
  });
});

describe('blur', () => {
  it('scales the radius with the picture and the amount', () => {
    expect(blurRadius(5, 1000)).toBe(20);
    expect(blurRadius(1, 100)).toBe(1);
    expect(blurRadius(10, 4000)).toBe(160);
  });
  it('averages neighbours, keeps the alpha channel and a flat area flat', () => {
    const w = 9;
    const img = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) img.set([i % w < 4 ? 0 : 255, 0, 0, 255], i * 4);
    blurRgba(img, w, w, 2);
    expect(img[0]).toBeLessThan(40);
    expect(img[8 * 4]).toBeGreaterThan(215);
    expect(img[4 * 4]).toBeGreaterThan(0);
    for (let i = 0; i < w * w; i++) expect(img[i * 4 + 3]).toBe(255);
    const flat = new Uint8ClampedArray(5 * 5 * 4).fill(90);
    blurRgba(flat, 5, 5, 3);
    expect(new Set(flat)).toEqual(new Set([90]));
  });
  it('fills the removed area with the blurred original, not the sharp one', () => {
    const w = 9;
    const src = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < w * w; i++) src.set([i % w < 4 ? 0 : 255, 0, 0, 255], i * 4);
    const mask = new Uint8Array(w * w);
    mask[4 * w + 8] = 255; // only one pixel is kept
    const out = compose(src, mask, w, w, { kind: 'blur', amount: 10 });
    const at = (x: number, y: number) => (y * w + x) * 4;
    expect(out[at(8, 4)]).toBe(255);
    expect(out[at(3, 4)]).toBeGreaterThan(0); // pure black in the original, blurred now
    expect(out[at(5, 4)]).toBeLessThan(255);
    expect(out[at(3, 4) + 3]).toBe(255);
  });
});
