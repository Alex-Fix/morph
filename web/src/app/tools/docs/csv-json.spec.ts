import { describe, expect, it } from 'vitest';
import { cleanHeaders, csvToJson, DocsError, jsonToCsv } from './csv-json';

describe('csv to json', () => {
  it('converts rows to objects', () => {
    expect(JSON.parse(csvToJson('a,b\n1,x\n2,y', false))).toEqual([{ a: '1', b: 'x' }, { a: '2', b: 'y' }]);
  });
  it('detects types without losing long ids', () => {
    expect(JSON.parse(csvToJson('n,b,e,id\n1.5,true,,12345678901234567890', true))).toEqual([{ n: 1.5, b: true, e: null, id: '12345678901234567890' }]);
    expect(JSON.parse(csvToJson('z\n007', true))).toEqual([{ z: '007' }]);
  });
  it('fixes headers', () => {
    expect(cleanHeaders(['a', '', 'a'])).toEqual(['a', 'column_2', 'a_2']);
  });
  it('handles quotes and __proto__ columns', () => {
    const j = JSON.parse(csvToJson('__proto__,t\n1,"a,""b"""', false)) as Record<string, string>[];
    expect(Object.keys(j[0])).toEqual(['__proto__', 't']);
    expect(j[0]['t']).toBe('a,"b"');
  });
  it('rejects empty and huge input', () => {
    expect(() => csvToJson('  ', false)).toThrow(DocsError);
    expect(() => csvToJson('a'.repeat(2_000_001), false)).toThrow(DocsError);
  });
});

describe('json to csv', () => {
  it('builds a union of keys and escapes', () => {
    expect(jsonToCsv('[{"a":1,"b":"x,y"},{"a":2,"c":null,"d":{"k":1}}]')).toBe('a,b,c,d\n1,"x,y",,\n2,,,"{""k"":1}"');
  });
  it('accepts a single object and a list of lists', () => {
    expect(jsonToCsv('{"a":1}')).toBe('a\n1');
    expect(jsonToCsv('[[1,2],["a b",3]]')).toBe('1,2\na b,3');
  });
  it('rejects non-tabular data and bad json', () => {
    expect(() => jsonToCsv('[1,2]')).toThrow(DocsError);
    expect(() => jsonToCsv('{')).toThrow(DocsError);
  });
});
