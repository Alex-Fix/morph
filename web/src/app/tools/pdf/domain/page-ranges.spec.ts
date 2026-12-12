import { describe, expect, it } from 'vitest';
import { indicesOf, parseRanges } from './page-ranges';

describe('parseRanges', () => {
  it('parses pages, ranges and open ends', () => {
    expect(parseRanges('1-3, 5, 8-', 10)).toEqual({ ok: true, ranges: [{ from: 1, to: 3 }, { from: 5, to: 5 }, { from: 8, to: 10 }] });
  });
  it('supports a leading open range and spaces', () => {
    expect(parseRanges(' -2 ,4 - 6', 6)).toEqual({ ok: true, ranges: [{ from: 1, to: 2 }, { from: 4, to: 6 }] });
  });
  it('rejects empty input and empty entries', () => {
    expect(parseRanges('  ', 5).ok).toBe(false);
    expect(parseRanges('1,,2', 5).ok).toBe(false);
    expect(parseRanges('1,', 5).ok).toBe(false);
  });
  it('rejects garbage', () => {
    expect(parseRanges('a', 5).ok).toBe(false);
    expect(parseRanges('-', 5).ok).toBe(false);
    expect(parseRanges('1-2-3', 5).ok).toBe(false);
  });
  it('rejects zero, out of range and backwards', () => {
    expect(parseRanges('0', 5).ok).toBe(false);
    expect(parseRanges('0-2', 5).ok).toBe(false);
    expect(parseRanges('6', 5).ok).toBe(false);
    expect(parseRanges('3-9', 5).ok).toBe(false);
    expect(parseRanges('4-2', 5).ok).toBe(false);
  });
  it('lists zero-based indices', () => {
    expect(indicesOf({ from: 2, to: 4 })).toEqual([1, 2, 3]);
  });
});
