import { clampPage, offsetOf, pageCount, rangeOf } from './sqlite-pager';

describe('pager', () => {
  it('counts pages, at least one', () => {
    expect(pageCount(0, 100)).toBe(1);
    expect(pageCount(100, 100)).toBe(1);
    expect(pageCount(101, 100)).toBe(2);
    expect(pageCount(1000, 100)).toBe(10);
  });

  it('clamps a page into range', () => {
    expect(clampPage(-3, 250, 100)).toBe(0);
    expect(clampPage(9, 250, 100)).toBe(2);
    expect(clampPage(NaN, 250, 100)).toBe(0);
    expect(clampPage(1.7, 250, 100)).toBe(1);
    expect(clampPage(5, 0, 100)).toBe(0);
  });

  it('gives offsets and row ranges', () => {
    expect(offsetOf(3, 100)).toBe(300);
    expect(rangeOf(0, 0, 100)).toEqual({ from: 0, to: 0 });
    expect(rangeOf(0, 42, 100)).toEqual({ from: 1, to: 42 });
    expect(rangeOf(2, 250, 100)).toEqual({ from: 201, to: 250 });
    expect(rangeOf(1, 200, 100)).toEqual({ from: 101, to: 200 });
  });
});
