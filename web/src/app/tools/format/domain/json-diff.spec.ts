import { describe, expect, it } from 'vitest';
import { DiffError, diffJson, joinPath, parseSide } from './json-diff';

describe('diffJson', () => {
  it('ignores key order and reports identical documents', () => {
    expect(diffJson({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }).identical).toBe(true);
  });
  it('finds added, removed and changed values with paths', () => {
    const d = diffJson({ a: 1, b: { c: [1, 2, 3] }, gone: true }, { a: 2, b: { c: [1, 5] }, new: 'x' });
    expect(d.changes).toEqual([
      { path: 'a', kind: 'changed', before: '1', after: '2' },
      { path: 'b.c[1]', kind: 'changed', before: '2', after: '5' },
      { path: 'b.c[2]', kind: 'removed', before: '3' },
      { path: 'gone', kind: 'removed', before: 'true' },
      { path: 'new', kind: 'added', after: '"x"' },
    ]);
  });
  it('treats type changes, null and numbers precisely', () => {
    expect(diffJson({ a: 1 }, { a: '1' }).changes[0].kind).toBe('changed');
    expect(diffJson({ a: null }, { a: {} }).changes).toHaveLength(1);
    expect(diffJson(0, -0).identical).toBe(true);
    expect(diffJson([], {}).changes[0].path).toBe('(whole document)');
  });
  it('quotes awkward keys and survives __proto__ keys', () => {
    expect(joinPath('a', 'x y')).toBe('a["x y"]');
    const a = JSON.parse('{"__proto__": 1}'), b = JSON.parse('{"__proto__": 2}');
    expect(diffJson(a, b).changes).toHaveLength(1);
  });
  it('compares very deep identical documents correctly', () => {
    const deep = (n: number, leaf: unknown) => { let v: unknown = leaf; for (let i = 0; i < n; i++) v = { a: v }; return v; };
    expect(diffJson(deep(300, 1), deep(300, 1)).identical).toBe(true);
    expect(diffJson(deep(300, 1), deep(300, 2)).identical).toBe(false);
  });
  it('caps the number of changes', () => {
    const big = Array.from({ length: 5000 }, (_, i) => i);
    const d = diffJson(big, big.map((x) => x + 1));
    expect(d.changes).toHaveLength(2000);
    expect(d.truncated).toBe(true);
  });
  it('explains bad input', () => {
    expect(() => parseSide('{', 'left')).toThrow(DiffError);
    expect(() => parseSide('  ', 'right')).toThrow(/right/);
  });
});
