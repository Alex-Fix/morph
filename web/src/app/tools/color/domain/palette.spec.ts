import { describe, expect, it } from 'vitest';
import { extractPalette } from './palette';

const px = (r: number, g: number, b: number, a = 255, n = 1) => Array(n).fill([r, g, b, a]).flat();

describe('extractPalette', () => {
  it('finds two flat colors and their shares', () => {
    const p = extractPalette(Uint8ClampedArray.from([...px(255, 0, 0, 255, 75), ...px(0, 0, 255, 255, 25)]), 4);
    expect(p.length).toBe(2);
    expect(p[0].hex).toBe('#ff0000');
    expect(p[0].share).toBeCloseTo(0.75, 5);
    expect(p[1].hex).toBe('#0000ff');
  });
  it('returns one color for a flat image and nothing for a transparent one', () => {
    expect(extractPalette(Uint8ClampedArray.from(px(10, 200, 30, 255, 50)), 6)).toHaveLength(1);
    expect(extractPalette(Uint8ClampedArray.from(px(10, 200, 30, 0, 50)), 6)).toEqual([]);
    expect(extractPalette(new Uint8ClampedArray(0), 6)).toEqual([]);
  });
  it('ignores transparent pixels and caps the count', () => {
    const data: number[] = [];
    for (let i = 0; i < 300; i++) data.push(...px((i * 7) % 256, (i * 13) % 256, (i * 29) % 256), ...px(1, 2, 3, 0));
    const p = extractPalette(Uint8ClampedArray.from(data), 5);
    expect(p.length).toBeLessThanOrEqual(5);
    expect(p.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 5);
    expect(p.every((c, i) => i === 0 || p[i - 1].share >= c.share)).toBe(true);
  });
});
