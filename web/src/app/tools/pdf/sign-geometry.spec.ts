import { describe, expect, it } from 'vitest';
import { Turn, drawBox, fitRect, rectFor, shownAspectOf, turnOf } from './sign-geometry';

/** The shown (upright) position of a point of the page's own coordinates, to check drawBox the other way round. */
function shownOf(x: number, y: number, width: number, height: number, turn: Turn): { px: number; py: number } {
  switch (turn) {
    case 0: return { px: x, py: height - y };
    case 90: return { px: y, py: x };
    case 180: return { px: width - x, py: y };
    default: return { px: height - y, py: width - x };
  }
}

describe('drawBox', () => {
  const W = 600;
  const H = 800;
  const rect = { x: 0.1, y: 0.2, w: 0.3, h: 0.1 };

  it('is the plain flip for an upright page', () => {
    const b = drawBox(rect, W, H, 0);
    expect(b).toEqual({ x: 60, y: 800 - 0.3 * 800, width: 180, height: 80, rotate: 0 });
  });

  for (const turn of [0, 90, 180, 270] as Turn[]) {
    it(`puts the picture's lower-left corner where the person put it (turn ${turn})`, () => {
      const b = drawBox(rect, W, H, turn);
      const sideways = turn === 90 || turn === 270;
      const shownW = sideways ? H : W;
      const shownH = sideways ? W : H;
      const { px, py } = shownOf(b.x, b.y, W, H, turn);
      expect(px).toBeCloseTo(rect.x * shownW, 6);
      expect(py).toBeCloseTo((rect.y + rect.h) * shownH, 6);
      // the width runs along the shown horizontal, so it is measured in shown units
      expect(b.width).toBeCloseTo(rect.w * shownW, 6);
      expect(b.height).toBeCloseTo(rect.h * shownH, 6);
      expect(b.rotate).toBe(turn);
    });

    it(`keeps the whole picture on the page (turn ${turn})`, () => {
      const b = drawBox({ x: 0, y: 0.9, w: 1, h: 0.1 }, W, H, turn);
      // far corners of the picture in page coordinates: origin + width along the rotated x axis, height along the rotated y axis
      const rad = (turn * Math.PI) / 180;
      const fx = b.x + b.width * Math.cos(rad) - b.height * Math.sin(rad);
      const fy = b.y + b.width * Math.sin(rad) + b.height * Math.cos(rad);
      for (const [cx, cy] of [[b.x, b.y], [fx, fy]]) {
        expect(cx).toBeGreaterThanOrEqual(-1e-6);
        expect(cx).toBeLessThanOrEqual(W + 1e-6);
        expect(cy).toBeGreaterThanOrEqual(-1e-6);
        expect(cy).toBeLessThanOrEqual(H + 1e-6);
      }
    });
  }
});

describe('helpers', () => {
  it('turnOf normalises angles', () => {
    expect(turnOf(0)).toBe(0);
    expect(turnOf(-90)).toBe(270);
    expect(turnOf(450)).toBe(90);
    expect(turnOf(89.9)).toBe(90);
  });
  it('fitRect keeps a rectangle on the page and not tiny', () => {
    expect(fitRect({ x: -1, y: 2, w: 0.2, h: 0.2 })).toEqual({ x: 0, y: 0.8, w: 0.2, h: 0.2 });
    expect(fitRect({ x: 0.9, y: 0.9, w: 0.5, h: 0.001 }).h).toBeGreaterThan(0.02);
    const r = fitRect({ x: 0.9, y: 0, w: 0.5, h: 0.1 });
    expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
  });
  it('rectFor derives the height from the picture shape, on any page shape', () => {
    const portrait = rectFor({ x: 0.1, y: 0.1, w: 0.3 }, 3, 600 / 800);
    const landscape = rectFor({ x: 0.1, y: 0.1, w: 0.3 }, 3, 800 / 600);
    expect((portrait.w * 600) / (portrait.h * 800)).toBeCloseTo(3, 6);
    expect((landscape.w * 800) / (landscape.h * 600)).toBeCloseTo(3, 6);
  });
  it('rectFor keeps the rectangle on the page and survives bad numbers', () => {
    const r = rectFor({ x: 0.95, y: 0.99, w: 0.5 }, 2, 0.75);
    expect(r.x + r.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(r.y + r.h).toBeLessThanOrEqual(1 + 1e-9);
    const bad = rectFor({ x: NaN, y: Infinity, w: NaN }, 2, 0.75);
    expect(Number.isFinite(bad.x + bad.y + bad.w + bad.h)).toBe(true);
    const tall = rectFor({ x: 0, y: 0, w: 1 }, 0.1, 2);
    expect(tall.h).toBeLessThanOrEqual(1);
  });
  it('shownAspectOf swaps for sideways pages', () => {
    expect(shownAspectOf(600, 800, 0)).toBeCloseTo(0.75);
    expect(shownAspectOf(600, 800, 90)).toBeCloseTo(800 / 600);
  });
});
