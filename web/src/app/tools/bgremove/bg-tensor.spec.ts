import { describe, expect, it } from 'vitest';
import { normalizeMask, rgbaToTensor } from './bg-tensor';

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

describe('rgbaToTensor', () => {
  it('writes planar RGB, normalised with the mean and standard deviation', () => {
    const rgba = new Uint8ClampedArray([255, 0, 128, 255]); // one pixel, size 1
    const t = rgbaToTensor(rgba, 1, MEAN, STD);
    expect(t).toHaveLength(3);
    expect(t[0]).toBeCloseTo((1 - 0.485) / 0.229, 5);
    expect(t[1]).toBeCloseTo((0 - 0.456) / 0.224, 5);
    expect(t[2]).toBeCloseTo((128 / 255 - 0.406) / 0.225, 5);
  });
  it('keeps the channels in separate planes', () => {
    const rgba = new Uint8ClampedArray(2 * 2 * 4);
    for (let i = 0; i < 4; i++) rgba.set([10 * (i + 1), 0, 0, 255], i * 4);
    const t = rgbaToTensor(rgba, 2, [0, 0, 0], [1, 1, 1]);
    // divided by the largest value (40 / 255), as rembg does
    expect(Array.from(t.slice(0, 4)).map((v) => Math.round(v * 40))).toEqual([10, 20, 30, 40]);
    expect(Array.from(t.slice(4, 12))).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('shows a see-through pixel against white', () => {
    const t = rgbaToTensor(new Uint8ClampedArray([0, 0, 0, 0]), 1, [0, 0, 0], [1, 1, 1]);
    expect(Array.from(t)).toEqual([1, 1, 1]);
    const half = rgbaToTensor(new Uint8ClampedArray([0, 0, 0, 51]), 1, [0, 0, 0], [1, 1, 1]);
    expect(half[0]).toBeCloseTo(1, 5); // 0.8 is the largest value, so it becomes 1
  });
  it('stretches a dark picture by its largest value, like rembg', () => {
    const t = rgbaToTensor(new Uint8ClampedArray([10, 20, 40, 255]), 1, [0, 0, 0], [1, 1, 1]);
    expect(Array.from(t)).toEqual([0.25, 0.5, 1]);
    const ref = rgbaToTensor(new Uint8ClampedArray([200, 100, 50, 255]), 1, [0, 0, 0], [1, 1, 1]);
    expect(Array.from(ref).map((v) => Math.round(v * 200))).toEqual([200, 100, 50]);
  });
  it('does not divide by zero on an all-black picture', () => {
    const t = rgbaToTensor(new Uint8ClampedArray([0, 0, 0, 255]), 1, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]);
    expect(Array.from(t)).toEqual([-1, -1, -1]);
  });
  it('refuses a buffer that is too short', () => {
    expect(() => rgbaToTensor(new Uint8ClampedArray(4), 2, MEAN, STD)).toThrow(RangeError);
  });
});

describe('normalizeMask', () => {
  it('stretches the range to 0..255', () => {
    expect(Array.from(normalizeMask([0.2, 0.4, 0.6]))).toEqual([0, 128, 255]);
    expect(Array.from(normalizeMask(new Float32Array([-3, 0, 5])))).toEqual([0, 96, 255]);
  });
  it('keeps a flat map as it is: all removed when low, all kept when high', () => {
    expect(Array.from(normalizeMask([0.01, 0.01, 0.01]))).toEqual([0, 0, 0]);
    expect(Array.from(normalizeMask([0.9, 0.9]))).toEqual([255, 255]);
  });
  it('only reads the requested count', () => {
    expect(Array.from(normalizeMask([0, 1, 99], 2))).toEqual([0, 255]);
  });
});
