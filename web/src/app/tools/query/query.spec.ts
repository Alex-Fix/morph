import { beforeAll, describe, expect, it } from 'vitest';
import { loadJq } from 'jq-wasm';
import { JQ_EXAMPLES, JSONPATH_EXAMPLES, JqEngine, MAX_RESULTS, QueryError, SAMPLE, jqFlags, parseInput, runJq, runJsonPath } from './query';

describe('JSONPath', () => {
  const doc = parseInput(SAMPLE);

  it('finds values and says where', () => {
    const r = runJsonPath(doc, '$.store.book[*].author');
    expect(r.values).toEqual(['Nigel Rees', 'Evelyn Waugh', 'Herman Melville', 'J. R. R. Tolkien']);
    expect(r.paths[0]).toBe("$['store']['book'][0]['author']");
    expect(r.total).toBe(4);
  });

  it('supports recursion, slices, negative indexes and filters', () => {
    expect(runJsonPath(doc, '$..price').total).toBe(5);
    expect(runJsonPath(doc, '$.store.book[0:2]').total).toBe(2);
    expect((runJsonPath(doc, '$.store.book[-1].title').values)).toEqual(['The Lord of the Rings']);
    expect(runJsonPath(doc, '$.store.book[?@.price < 10].title').values).toEqual(['Sayings of the Century', 'Moby Dick']);
    expect(runJsonPath(doc, '$.store.book[?@.isbn].title').total).toBe(2);
    expect(runJsonPath(doc, '$.nothing').total).toBe(0);
  });

  it('every example runs on the sample', () => {
    for (const x of JSONPATH_EXAMPLES) expect(() => runJsonPath(doc, x.query), x.query).not.toThrow();
  });

  it('writes keys with quotes safely in paths', () => {
    expect(runJsonPath({ "it's": { 'a\\b': 1 } }, '$..*').paths).toContain("$['it\\'s']['a\\\\b']");
  });

  it('explains bad input and bad queries', () => {
    expect(() => parseInput('{')).toThrow(/Not valid JSON/);
    expect(() => parseInput('  ')).toThrow(/Paste some JSON/);
    expect(() => parseInput('x'.repeat(2_000_001))).toThrow(/too large/);
    expect(() => runJsonPath(doc, '$.[')).toThrow(/Not a valid JSONPath/);
    expect(() => runJsonPath(doc, '  ')).toThrow(QueryError);
  });

  it('caps the matches but counts all of them', () => {
    const big = Array.from({ length: MAX_RESULTS + 50 }, (_, i) => i);
    const r = runJsonPath(big, '$[*]');
    expect(r.values.length).toBe(MAX_RESULTS);
    expect(r.total).toBe(MAX_RESULTS + 50);
  });

  it('does not touch the prototype for hostile keys and paths', () => {
    const hostile = JSON.parse('{"__proto__": {"x": 1}, "constructor": {"y": 2}}') as unknown;
    expect(runJsonPath(hostile, '$.__proto__.x').values).toEqual([1]);
    expect(({} as { x?: number }).x).toBeUndefined();
  });
});

describe('jq', () => {
  let engine: JqEngine;

  beforeAll(async () => {
    const name = 'node:fs';
    const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string): Uint8Array };
    engine = await loadJq({ wasmBinary: fs.readFileSync('node_modules/jq-wasm/dist/build/jq.wasm') });
  });

  const job = (query: string, extra: Partial<Parameters<typeof runJq>[1]> = {}) => ({ input: SAMPLE, query, compact: false, raw: false, sortKeys: false, slurp: false, ...extra });

  it('runs programs and prints one result per line', () => {
    expect(runJq(engine, job('.store.book[].title', { compact: true })).text.split('\n')).toHaveLength(4);
    expect(runJq(engine, job('[.store.book[].price] | add', { compact: true })).text).toBe('53.92');
  });

  it('honours the options', () => {
    expect(runJq(engine, job('.store.bicycle', { compact: true })).text).toBe('{"color":"red","price":399}');
    expect(runJq(engine, job('.store.bicycle.color', { raw: true })).text).toBe('red');
    expect(runJq(engine, job('.store.bicycle | keys', { compact: true, sortKeys: true })).text).toBe('["color","price"]');
    expect(runJq(engine, { ...job('length', { slurp: true }), input: '1 2 3' }).text).toBe('3');
    expect(jqFlags({ compact: true, raw: true, sortKeys: true, slurp: true })).toEqual(['-c', '-r', '-S', '-s']);
  });

  it('every example runs on the sample', () => {
    for (const x of JQ_EXAMPLES) expect(() => runJq(engine, job(x.query)), x.query).not.toThrow();
  });

  it('reports jq errors', () => {
    expect(() => runJq(engine, job('.store |'))).toThrow(QueryError);
    expect(() => runJq(engine, { ...job('.'), input: '{' })).toThrow(QueryError);
    expect(() => runJq(engine, job('  '))).toThrow(/Type a jq program/);
    expect(() => runJq(engine, { ...job('.'), input: ' ' })).toThrow(/Paste some JSON/);
  });

  it('cannot read files or the environment', () => {
    expect(() => runJq(engine, job('input_filename'))).not.toThrow();
    expect(() => runJq(engine, job('import "x" as x; .'))).toThrow(QueryError);
    expect(runJq(engine, job('$ENV | length', { compact: true })).text).toMatch(/^\d+$/);
  });

  it('cuts very long output', () => {
    const r = runJq(engine, job('"x" * 1100000', { raw: true }));
    expect(r.truncated).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(1_000_000);
  });
});
