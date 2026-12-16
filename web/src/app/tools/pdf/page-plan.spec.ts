import { describe, expect, it } from 'vitest';
import { initialPlan, isChanged, keptPages, moveItem, rotateItem, toggleRemoved } from './page-plan';

describe('page plan', () => {
  it('starts unchanged', () => {
    const p = initialPlan(3);
    expect(p.map((x) => x.index)).toEqual([0, 1, 2]);
    expect(isChanged(p)).toBe(false);
    expect(keptPages(p)).toEqual([{ index: 0, rotate: 0 }, { index: 1, rotate: 0 }, { index: 2, rotate: 0 }]);
  });
  it('rotates in steps and wraps around', () => {
    let p = initialPlan(2);
    p = rotateItem(p, 1, 90);
    expect(p[1].rotate).toBe(90);
    p = rotateItem(rotateItem(rotateItem(p, 1, 90), 1, 90), 1, 90);
    expect(p[1].rotate).toBe(0);
    expect(rotateItem(initialPlan(1), 0, -90)[0].rotate).toBe(270);
    expect(isChanged(rotateItem(initialPlan(2), 0, 90))).toBe(true);
  });
  it('removes and restores a page', () => {
    let p = toggleRemoved(initialPlan(3), 1);
    expect(keptPages(p).map((x) => x.index)).toEqual([0, 2]);
    expect(isChanged(p)).toBe(true);
    p = toggleRemoved(p, 1);
    expect(isChanged(p)).toBe(false);
  });
  it('moves a card and clamps the target', () => {
    expect(moveItem(initialPlan(4), 0, 2).map((x) => x.index)).toEqual([1, 2, 0, 3]);
    expect(moveItem(initialPlan(4), 3, 0).map((x) => x.index)).toEqual([3, 0, 1, 2]);
    expect(moveItem(initialPlan(3), 0, 99).map((x) => x.index)).toEqual([1, 2, 0]);
    expect(moveItem(initialPlan(3), 1, -5).map((x) => x.index)).toEqual([1, 0, 2]);
    expect(moveItem(initialPlan(3), 7, 0).map((x) => x.index)).toEqual([0, 1, 2]);
    expect(isChanged(moveItem(initialPlan(3), 0, 1))).toBe(true);
  });
  it('keeps rotation with its card when moved', () => {
    const p = moveItem(rotateItem(initialPlan(3), 0, 90), 0, 2);
    expect(keptPages(p)).toEqual([{ index: 1, rotate: 0 }, { index: 2, rotate: 0 }, { index: 0, rotate: 90 }]);
  });
});
