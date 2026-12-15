import { describe, expect, it } from 'vitest';
import { OpenApiError, SAMPLE, deref, exampleFor, filterOperations, parseSpec, schemaTree, summarize } from './openapi';

describe('parseSpec', () => {
  it('reads YAML and JSON', () => {
    expect((parseSpec(SAMPLE) as { openapi: string }).openapi).toBe('3.0.3');
    expect((parseSpec('{"openapi":"3.1.0","paths":{}}') as { openapi: string }).openapi).toBe('3.1.0');
  });
  it('explains mistakes', () => {
    expect(() => parseSpec('')).toThrow(/Paste/);
    expect(() => parseSpec('{ nope')).toThrow(/Not valid JSON/);
    expect(() => parseSpec('a: [1')).toThrow(/Not valid YAML/);
    expect(() => parseSpec('{"a":"' + 'x'.repeat(5_000_001) + '"}')).toThrow(/too large/);
    expect(() => parseSpec('a: ' + 'x'.repeat(5_000_001))).toThrow(/too large/);
  });
  it('refuses an alias bomb', () => {
    const lines = ['a: &a [x,x,x,x,x,x,x,x,x]'];
    for (let i = 0; i < 12; i++) lines.push(`b${i}: &b${i} [${Array(9).fill(i === 0 ? '*a' : `*b${i - 1}`).join(',')}]`);
    expect(() => parseSpec(lines.join('\n'))).toThrow(OpenApiError);
  });
});

describe('summarize', () => {
  const s = summarize(parseSpec(SAMPLE));
  it('lists the basics', () => {
    expect(s.title).toBe('Pet store');
    expect(s.apiVersion).toBe('1.0.0');
    expect(s.servers[0].url).toBe('https://api.example.com/v1');
    expect(s.tags[0].name).toBe('pets');
    expect(s.operations.map((o) => o.id)).toEqual(['get /pets', 'post /pets', 'get /pets/{petId}']);
  });
  it('reads parameters, bodies and responses', () => {
    const list = s.operations[0];
    expect(list.params[0]).toMatchObject({ name: 'limit', in: 'query', required: false, type: 'integer (int32)' });
    expect(list.responses[0].bodies[0].schema?.type).toBe('array');
    const add = s.operations[1];
    expect(add.requestBody?.required).toBe(true);
    expect(add.requestBody?.bodies[0].example).toContain('"name": "Rex"');
    expect(s.operations[2].params[0].required).toBe(true);
  });
  it('writes a curl example', () => {
    expect(s.operations[1].curl).toContain("curl -X POST 'https://api.example.com/v1/pets'");
    expect(s.operations[1].curl).toContain("-H 'Content-Type: application/json'");
    expect(s.operations[2].curl).toContain('/pets/<petId>');
  });
  it('lists schemas, merging allOf', () => {
    const pet = s.schemas.find((x) => x.name === 'Pet')!;
    expect(pet.node.children.map((c) => c.name)).toEqual(['name', 'tag', 'id', 'status']);
    expect(pet.node.children[0].required).toBe(true);
    expect(pet.node.children[3].notes.join(' ')).toContain('available');
  });
  it('rejects documents that are not OpenAPI', () => {
    expect(() => summarize([])).toThrow(OpenApiError);
    expect(() => summarize({ info: {} })).toThrow(/openapi/);
    expect(() => summarize({ openapi: '3.0.0' })).toThrow(/paths/);
  });
  it('reads Swagger 2', () => {
    const v2 = summarize({
      swagger: '2.0', host: 'api.test', basePath: '/v2', schemes: ['https'], info: { title: 'Old', version: '1' },
      paths: { '/x': { post: { parameters: [{ name: 'body', in: 'body', required: true, schema: { $ref: '#/definitions/X' } }], responses: { 200: { description: 'ok', schema: { $ref: '#/definitions/X' } } } } } },
      definitions: { X: { type: 'object', properties: { a: { type: 'integer' } } } },
    });
    expect(v2.servers[0].url).toBe('https://api.test/v2');
    expect(v2.operations[0].requestBody?.bodies[0].schema?.children[0].name).toBe('a');
    expect(v2.operations[0].responses[0].bodies[0].example).toContain('"a": 0');
    expect(v2.schemas[0].name).toBe('X');
  });
});

describe('references', () => {
  const root = { components: { schemas: { A: { type: 'object', properties: { next: { $ref: '#/components/schemas/A' }, n: { type: 'integer' } } } } } };
  it('stops at loops', () => {
    const t = schemaTree(root, { $ref: '#/components/schemas/A' });
    expect(t.children[0].more).toBe(true);
    expect(exampleFor(root, { $ref: '#/components/schemas/A' })).toEqual({ next: null, n: 0 });
  });
  it('never follows remote references', () => {
    expect(deref(root, { $ref: 'https://evil.test/x.json' })).toMatchObject({ description: expect.stringContaining('not loaded') });
    expect(deref(root, { $ref: '#/nope/none' })).toBeUndefined();
  });
  it('survives a chain of references that points at itself', () => {
    const r = { a: { $ref: '#/b' }, b: { $ref: '#/a' } };
    expect(() => deref(r, { $ref: '#/a' })).not.toThrow();
  });
  it('cuts very deep and very wide schemas', () => {
    let deep: unknown = { type: 'string' };
    for (let i = 0; i < 50; i++) deep = { type: 'object', properties: { x: deep } };
    const t = schemaTree({}, deep);
    let n = 0, c = t;
    while (c.children.length) { c = c.children[0]; n++; }
    expect(n).toBeLessThanOrEqual(7);
    const wide = { type: 'object', properties: Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`p${i}`, { type: 'string' }])) };
    expect(schemaTree({}, wide).children.length).toBe(60);
  });
  it('does not pollute from hostile names', () => {
    const o = summarize({ openapi: '3.0.0', paths: { '/__proto__': { get: { responses: {} } } }, components: { schemas: { __proto__: { type: 'string' } } } });
    expect(o.operations[0].path).toBe('/__proto__');
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('filterOperations', () => {
  const ops = summarize(parseSpec(SAMPLE)).operations;
  it('filters by text and method', () => {
    expect(filterOperations(ops, 'petId', '').length).toBe(1);
    expect(filterOperations(ops, '', 'post').length).toBe(1);
    expect(filterOperations(ops, 'PETS', 'get').length).toBe(2);
    expect(filterOperations(ops, 'zzz', '').length).toBe(0);
  });
});

describe('hardening', () => {
  it('stays small when schemas share references', () => {
    const schemas: Record<string, unknown> = {};
    for (let i = 0; i < 8; i++) schemas[`S${i}`] = { type: 'object', properties: Object.fromEntries(Array.from({ length: 10 }, (_, k) => [`p${k}`, { $ref: `#/components/schemas/S${i + 1}` }])) };
    schemas['S8'] = { type: 'string' };
    const t0 = Date.now();
    const s = summarize({ openapi: '3.0.0', paths: {}, components: { schemas } });
    expect(Date.now() - t0).toBeLessThan(3000);
    const count = (n: { children: unknown[] }): number => 1 + (n.children as { children: unknown[] }[]).reduce((a, c) => a + count(c), 0);
    expect(count(s.schemas[0].node)).toBeLessThan(2000);
  });
  it('quotes hostile header names in curl', () => {
    const s = summarize({ openapi: '3.0.0', servers: [{ url: 'https://a.test' }], paths: { '/x': { get: { parameters: [{ name: "X'; echo pwned; '", in: 'header', required: true }], responses: {} } } } });
    expect(s.operations[0].curl).toContain("-H 'X'\\''; echo pwned; '\\'': value'");
  });
  it('lets an operation parameter override the path-level one', () => {
    const s = summarize({ openapi: '3.0.0', paths: { '/x': { parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }], get: { parameters: [{ name: 'q', in: 'query', schema: { type: 'integer' } }], responses: {} } } } });
    expect(s.operations[0].params.length).toBe(1);
    expect(s.operations[0].params[0].type).toBe('integer');
  });
  it('decodes percent-encoded pointers and ignores inherited keys', () => {
    const r = { paths: { '/pets/{id}': { ok: 1 } } };
    expect(deref(r, { $ref: '#/paths/~1pets~1%7Bid%7D' })).toEqual({ ok: 1 });
    expect(deref(r, { $ref: '#/constructor' })).toBeUndefined();
  });
});

