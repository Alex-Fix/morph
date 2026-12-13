import { describe, expect, it } from 'vitest';
import { ConvertError, jsonToYaml, yamlToJson } from './yaml-json';

describe('yaml-json', () => {
  it('converts YAML to JSON', () => {
    const r = yamlToJson('name: Morph\ntags:\n  - a\n  - b\nnested:\n  on: true\n  n: 3\n');
    expect(JSON.parse(r.text)).toEqual({ name: 'Morph', tags: ['a', 'b'], nested: { on: true, n: 3 } });
    expect(r.documents).toBe(1);
  });

  it('turns several documents into an array', () => {
    const r = yamlToJson('a: 1\n---\nb: 2\n');
    expect(JSON.parse(r.text)).toEqual([{ a: 1 }, { b: 2 }]);
    expect(r.documents).toBe(2);
  });

  it('points at the line of a YAML error', () => {
    try {
      yamlToJson('ok: 1\nbad: [1, 2\nnext: 3\n');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConvertError);
      expect((e as ConvertError).line).toBeGreaterThan(1);
      expect((e as ConvertError).message).toMatch(/^Line \d+:/);
    }
  });

  it('converts JSON to YAML and back', () => {
    const y = jsonToYaml('{"a":1,"list":[1,2],"s":"x: y"}').text;
    expect(y).toContain('a: 1');
    expect(JSON.parse(yamlToJson(y).text)).toEqual({ a: 1, list: [1, 2], s: 'x: y' });
  });

  it('applies merge keys and refuses huge input', () => {
    const r = yamlToJson('base: &b {x: 1}\nchild:\n  <<: *b\n  y: 2\n');
    expect(JSON.parse(r.text).child).toEqual({ x: 1, y: 2 });
    expect(() => yamlToJson('a'.repeat(1_000_001))).toThrow(/too large/);
  });

  it('reports invalid JSON', () => {
    expect(() => jsonToYaml('{nope')).toThrow(/Not valid JSON/);
  });

  it('limits alias expansion', () => {
    const bomb = 'a: &a [1,2,3,4,5,6,7,8,9]\n' + Array.from({ length: 150 }, (_, i) => `k${i}: *a`).join('\n');
    expect(() => yamlToJson(bomb)).toThrow(/alias/i);
  });
});
