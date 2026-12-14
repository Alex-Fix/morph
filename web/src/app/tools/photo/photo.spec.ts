import { describe, expect, it } from 'vitest';
import { baseName, fileName, limitPixels, pageFor, PhotoError, targetSize } from './photo';

describe('targetSize', () => {
  it('keeps the ratio from one side', () => {
    expect(targetSize(4000, 3000, { width: 1000, height: null, keepRatio: true })).toEqual({ width: 1000, height: 750 });
    expect(targetSize(4000, 3000, { width: null, height: 600, keepRatio: true })).toEqual({ width: 800, height: 600 });
  });
  it('fits inside a box when both are set', () => {
    expect(targetSize(4000, 3000, { width: 800, height: 800, keepRatio: true })).toEqual({ width: 800, height: 600 });
  });
  it('stretches when the ratio is free', () => {
    expect(targetSize(400, 300, { width: 100, height: 100, keepRatio: false })).toEqual({ width: 100, height: 100 });
  });
  it('ignores empty or bad values', () => {
    expect(targetSize(400, 300, { width: NaN, height: 0, keepRatio: true })).toEqual({ width: 400, height: 300 });
  });
  it('refuses huge sizes', () => {
    expect(() => targetSize(100, 100, { width: 20000, height: null, keepRatio: true })).toThrow(PhotoError);
  });
});

describe('limitPixels', () => {
  it('leaves normal photos alone', () => expect(limitPixels(4032, 3024)).toEqual({ width: 4032, height: 3024, scaled: false }));
  it('scales a 48 MP photo into the limit', () => {
    const r = limitPixels(8064, 6048);
    expect(r.scaled).toBe(true);
    expect(r.width * r.height).toBeLessThanOrEqual(16_000_000);
    expect(Math.abs(r.width / r.height - 8064 / 6048)).toBeLessThan(0.01);
  });
});

describe('names and pages', () => {
  it('builds names', () => {
    expect(baseName('a.b.jpg')).toBe('a.b');
    expect(fileName('photo.HEIC', 'small', 'jpeg')).toBe('photo-small.jpg');
  });
  it('fits the page', () => {
    expect(pageFor('fit', 30000, 15000).width).toBe(14400);
    expect(pageFor('fit', 300, 200)).toMatchObject({ width: 300, height: 200 });
    const p = pageFor('a4', 1000, 500);
    expect(p.width).toBeGreaterThan(p.height);
    expect(p.x).toBeGreaterThanOrEqual(24 - 0.001);
    expect(p.x + p.w).toBeLessThanOrEqual(p.width);
  });
});
