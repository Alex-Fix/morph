import { describe, expect, it } from 'vitest';
import { KEEP, DROP, applyEdits, buildMask, featherMask, featherRadius, paintDisc, paintStroke, resizePlane, sharpenMask } from './bg-mask';

describe('resizePlane (bilinear)', () => {
  it('copies when the size does not change', () => {
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = resizePlane(a, 2, 2, 2, 2);
    expect(Array.from(b)).toEqual([1, 2, 3, 4]);
    expect(b).not.toBe(a);
  });
  it('interpolates between pixel centres when enlarging', () => {
    const out = resizePlane(new Uint8Array([0, 100]), 2, 1, 4, 1);
    expect(Array.from(out)).toEqual([0, 25, 75, 100]);
  });
  it('interpolates in both directions and keeps a flat plane flat', () => {
    expect(Array.from(resizePlane(new Uint8Array([0, 0, 200, 200]), 2, 2, 2, 4))).toEqual([0, 0, 50, 50, 150, 150, 200, 200]);
    expect(new Set(resizePlane(new Uint8Array(9).fill(77), 3, 3, 10, 7))).toEqual(new Set([77]));
  });
  it('shrinks and handles a single pixel source', () => {
    expect(resizePlane(new Uint8Array([9]), 1, 1, 3, 2)).toEqual(new Uint8Array(6).fill(9));
    expect(resizePlane(new Uint8Array([0, 100, 0, 100]), 4, 1, 2, 1)).toHaveLength(2);
  });
  it('works on signed planes too', () => {
    const out = resizePlane(new Int16Array([-255, 255]), 2, 1, 4, 1);
    expect(Array.from(out)).toEqual([-255, -127, 128, 255]);
  });
});

describe('sharpenMask', () => {
  it('does nothing at 0 and pushes values to the ends at 1', () => {
    const m = new Uint8Array([0, 64, 128, 192, 255]);
    sharpenMask(m, 0);
    expect(Array.from(m)).toEqual([0, 64, 128, 192, 255]);
    sharpenMask(m, 1);
    expect([m[0], m[1], m[3], m[4]]).toEqual([0, 0, 255, 255]);
  });
  it('keeps the order of values and the middle in the middle', () => {
    const m = Uint8Array.from({ length: 256 }, (_, i) => i);
    sharpenMask(m, 0.5);
    for (let i = 1; i < 256; i++) expect(m[i]).toBeGreaterThanOrEqual(m[i - 1]);
    expect(Math.abs(m[128] - 128)).toBeLessThanOrEqual(2);
  });
});

describe('featherMask', () => {
  it('softens a hard edge and keeps flat areas and the total roughly equal', () => {
    const w = 20;
    const m = new Uint8Array(w * 4);
    for (let y = 0; y < 4; y++) for (let x = 10; x < w; x++) m[y * w + x] = 255;
    const before = m.reduce((a, b) => a + b, 0);
    featherMask(m, w, 4, 3);
    expect(m[0]).toBe(0);
    expect(m[w - 1]).toBe(255);
    expect(m[9]).toBeGreaterThan(0);
    expect(m[10]).toBeLessThan(255);
    for (let x = 1; x < w; x++) expect(m[x]).toBeGreaterThanOrEqual(m[x - 1]);
    expect(Math.abs(m.reduce((a, b) => a + b, 0) - before) / before).toBeLessThan(0.02);
  });
  it('does nothing for a radius below one pixel', () => {
    const m = new Uint8Array([0, 255, 0, 255]);
    featherMask(m, 2, 2, 0.5);
    expect(Array.from(m)).toEqual([0, 255, 0, 255]);
  });
  it('turns the slider into pixels relative to the picture', () => {
    expect(featherRadius(0, 4000)).toBe(0);
    expect(featherRadius(10, 1000)).toBe(10);
    expect(featherRadius(5, 4000)).toBe(20);
  });
});

describe('brush', () => {
  it('paints a disc and reports whether anything changed', () => {
    const e = new Int16Array(11 * 11);
    expect(paintDisc(e, 11, 11, 5.5, 5.5, 3, 'restore')).toBe(true);
    expect(e[5 * 11 + 5]).toBe(KEEP);
    expect(e[0]).toBe(0);
    expect(paintDisc(e, 11, 11, 5.5, 5.5, 3, 'restore')).toBe(false);
    expect(paintDisc(e, 11, 11, 5.5, 5.5, 1, 'erase')).toBe(true);
    expect(e[5 * 11 + 5]).toBe(DROP);
  });
  it('stays inside the plane at the edges', () => {
    const e = new Int16Array(4 * 4);
    paintDisc(e, 4, 4, -1, -1, 3, 'erase');
    paintDisc(e, 4, 4, 100, 100, 3, 'erase');
    expect(e[0]).toBe(DROP);
    expect(e[15]).toBe(0);
  });
  it('leaves no gaps along a stroke', () => {
    const e = new Int16Array(40 * 5);
    paintStroke(e, 40, 5, { x: 2, y: 2.5 }, { x: 37, y: 2.5 }, 1.5, 'restore');
    for (let x = 2; x <= 37; x++) expect(e[2 * 40 + x]).toBe(KEEP);
  });
  it('raises the mask where restored and lowers it where erased, leaving the rest', () => {
    const mask = new Uint8Array([10, 10, 200, 200]);
    const edit = new Int16Array([KEEP, 0, DROP, 0]);
    applyEdits(mask, 2, 2, edit, 2, 2);
    expect(Array.from(mask)).toEqual([255, 10, 0, 200]);
  });
  it('scales a smaller edit plane to the mask', () => {
    const mask = new Uint8Array(16).fill(100);
    applyEdits(mask, 4, 4, new Int16Array([DROP]), 1, 1);
    expect(new Set(mask)).toEqual(new Set([0]));
  });
});

describe('buildMask', () => {
  const base = new Uint8Array(4 * 4);
  for (let y = 0; y < 4; y++) for (let x = 2; x < 4; x++) base[y * 4 + x] = 255;
  it('scales the model mask up to the picture', () => {
    const m = buildMask(base, 4, 4, 40, 40, { sharpness: 0, feather: 0 });
    expect(m).toHaveLength(1600);
    expect(m[0]).toBe(0);
    expect(m[39]).toBe(255);
    expect(m[20 * 40 + 20]).toBeGreaterThan(0);
    expect(m[20 * 40 + 20]).toBeLessThan(255);
  });
  it('sharpness makes the edge band narrower', () => {
    const soft = buildMask(base, 4, 4, 40, 40, { sharpness: 0, feather: 0 });
    const sharp = buildMask(base, 4, 4, 40, 40, { sharpness: 1, feather: 0 });
    const band = (m: Uint8Array) => Array.from(m.slice(0, 40)).filter((v) => v > 0 && v < 255).length;
    expect(band(sharp)).toBeLessThan(band(soft));
  });
  it('applies brush edits given at another size', () => {
    const edit = new Int16Array(10 * 10);
    paintDisc(edit, 10, 10, 1, 1, 1.5, 'restore');
    const m = buildMask(base, 4, 4, 40, 40, { sharpness: 0, feather: 0 }, { data: edit, width: 10, height: 10 });
    expect(m[2 * 40 + 2]).toBe(255);
    expect(m[39 * 40 + 0]).toBe(0);
  });
});
