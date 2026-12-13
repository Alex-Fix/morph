import { describe, expect, it } from 'vitest';
import { jsonToTypes, TypesError } from './types';

describe('typescript', () => {
  it('infers nested objects, arrays and optional fields', () => {
    const out = jsonToTypes('{"id":1,"name":"a","tags":["x"],"owner":{"email":"e"},"items":[{"a":1},{"a":2,"b":true}]}', 'ts');
    expect(out).toContain('export interface Root {');
    expect(out).toContain('id: number;');
    expect(out).toContain('tags: string[];');
    expect(out).toContain('owner: Owner;');
    expect(out).toContain('items: Item[];');
    expect(out).toContain('b?: boolean;');
  });
  it('makes unions and quotes odd keys', () => {
    const out = jsonToTypes('{"a-b":[1,"x",null]}', 'ts');
    expect(out).toContain('"a-b": (number | string | null)[];');
  });
  it('handles a root array of primitives', () => expect(jsonToTypes('[1,2]', 'ts')).toBe('export type Root = number[];'));
  it('rejects invalid JSON', () => expect(() => jsonToTypes('{', 'ts')).toThrow(TypesError));
  it('does not clash names', () => {
    const out = jsonToTypes('{"a":{"x":1},"b":{"a":{"y":1}}}', 'ts');
    expect(out.match(/interface A\b/g)?.length).toBe(1);
    expect(out).toContain('interface A2');
  });
});

describe('csharp', () => {
  it('maps types and names', () => {
    const out = jsonToTypes('{"user_id":1,"price":1.5,"ok":true,"list":[{"n":"x"}],"maybe":null}', 'csharp');
    expect(out).toContain('public class Root');
    expect(out).toContain('[JsonPropertyName("user_id")]');
    expect(out).toContain('public long UserId { get; set; }');
    expect(out).toContain('public double Price { get; set; }');
    expect(out).toContain('public List<ListItem> List');
  });
});
