import { describe, expect, it } from 'vitest';
import { MAX_DEPTH, childPath, containerPaths, flattenTree, keyText } from './json-tree';

const doc = { a: 1, list: [10, { x: null }, []], s: 'hi', o: {} };

describe('flattenTree', () => {
  it('lists every row of an open document, with closing brackets and commas', () => {
    const { rows, truncated } = flattenTree(doc, new Set(), 100);
    expect(truncated).toBe(false);
    expect(rows.map((r) => (r.close ?? (r.key ?? (r.index !== null ? r.index : '·')) + ':' + (r.text || r.kind)))).toEqual([
      '·:object', 'a:1', 'list:array', '0:10', '1:object', 'x:null', '}', '2:array', ']', 's:"hi"', 'o:object', '}',
    ]);
    expect(rows[1].comma).toBe(true);
    expect(rows.find((r) => r.key === 'o')!.expandable).toBe(false); // empty object: nothing to fold
    expect(rows.at(-1)!.close).toBe('}');
  });
  it('hides what is inside a collapsed node and keeps its count', () => {
    const { rows } = flattenTree(doc, new Set(['/list']), 100);
    const list = rows.find((r) => r.key === 'list')!;
    expect(list).toMatchObject({ collapsed: true, size: 3, expandable: true, comma: true });
    expect(rows.some((r) => r.key === 'x')).toBe(false);
    expect(rows.filter((r) => r.close).length).toBe(1);
  });
  it('keeps the path of a node stable and escapes slashes', () => {
    expect(childPath('', 'a/b~c')).toBe('/a~1b~0c');
    const { rows } = flattenTree({ 'a/b': [1] }, new Set(), 100);
    expect(rows[1].path).toBe('/a~1b');
    expect(rows[2].path).toBe('/a~1b/0');
  });
  it('stops at the limit and says so', () => {
    const big = Array.from({ length: 50 }, (_, i) => i);
    const f = flattenTree(big, new Set(), 10);
    expect(f.rows.length).toBe(10);
    expect(f.truncated).toBe(true);
  });
  it('shows scalars as JSON text and cuts very long strings', () => {
    expect(flattenTree('x', new Set(), 5).rows[0]).toMatchObject({ kind: 'string', text: '"x"' });
    expect(flattenTree(true, new Set(), 5).rows[0]).toMatchObject({ kind: 'boolean', text: 'true' });
    const long = flattenTree('y'.repeat(1000), new Set(), 5).rows[0].text;
    expect(long.length).toBeLessThan(310);
    expect(long.endsWith('…')).toBe(true);
  });
  it('collapses the root too when asked, but an empty root is just one row', () => {
    expect(flattenTree({ a: 1 }, new Set(['']), 5).rows.length).toBe(1);
    expect(flattenTree([], new Set(['']), 5).rows).toHaveLength(1);
  });
});

describe('flattenTree edge cases', () => {
  it('gives every row its own id, even when a key looks like a closing row', () => {
    const { rows } = flattenTree(JSON.parse('{"a":{"x":1},"a#end":2,"":3,"__proto__":4}'), new Set(), 100);
    const ids = rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(rows.filter((r) => r.key !== null).map((r) => r.key)).toEqual(['a', 'x', 'a#end', '', '__proto__']);
  });
  it('does not overflow the stack on a very deep document', () => {
    const deep = JSON.parse('['.repeat(50_000) + ']'.repeat(50_000));
    const f = flattenTree(deep, new Set(), 100_000);
    expect(f.truncated).toBe(true);
    expect(Math.max(...f.rows.map((r) => r.depth))).toBeLessThanOrEqual(MAX_DEPTH);
    expect(containerPaths(deep).size).toBeLessThanOrEqual(MAX_DEPTH);
  });
  it('writes property names as JSON does', () => {
    expect(keyText('a"b\n')).toBe('"a\\"b\\n"');
    expect(keyText('')).toBe('""');
    expect(keyText('k'.repeat(1000)).length).toBeLessThan(310);
  });
});

describe('containerPaths', () => {
  it('lists the folds below the root, not leaves or empty containers', () => {
    expect([...containerPaths(doc)].sort()).toEqual(['/list', '/list/1']);
    expect([...containerPaths(doc, true)].sort()).toEqual(['', '/list', '/list/1']);
    expect(containerPaths(5).size).toBe(0);
  });
});
