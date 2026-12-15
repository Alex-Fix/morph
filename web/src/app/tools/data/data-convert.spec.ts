import { describe, expect, it } from 'vitest';
import { DataError, DEFAULT_OPTIONS, FORMATS, convertData, detectFormat, parseData, stringifyData } from './data-convert';

const O = DEFAULT_OPTIONS;

describe('data converter', () => {
  it('converts the same data through every format and back', () => {
    const data = { name: 'Morph', private: true, count: 3, tags: ['a', 'b'], nested: { x: 1.5, y: 'text' } };
    for (const f of FORMATS.filter((x) => x !== 'csv' && x !== 'xml')) {
      expect(parseData(f, stringifyData(f, data, O), O), f).toEqual(data);
    }
  });

  it('reads and writes XML with attributes and repeated elements', () => {
    const xml = '<library><book id="1"><title>One</title></book><book id="2"><title>Two</title></book></library>';
    const v = parseData('xml', xml, O) as { library: { book: { '@_id': number; title: string }[] } };
    expect(v.library.book.map((b) => b['@_id'])).toEqual([1, 2]);
    const out = stringifyData('xml', v, O);
    expect(out).toContain('<book id="1">');
    expect(parseData('xml', out, O)).toEqual(v);
  });

  it('can ignore attributes and keep XML values as text', () => {
    const v = parseData('xml', '<a x="1"><b>007</b></a>', { ...O, attributes: false, types: false });
    expect(v).toEqual({ a: { b: '007' } });
  });

  it('wraps data without a single outer key in the chosen root', () => {
    expect(stringifyData('xml', { a: 1, b: 2 }, { ...O, root: 'doc' })).toBe('<doc>\n  <a>1</a>\n  <b>2</b>\n</doc>');
    expect(stringifyData('xml', [1, 2], { ...O, root: 'list' })).toBe('<list>\n  <item>1</item>\n  <item>2</item>\n</list>');
    expect(() => stringifyData('xml', { a: 1 }, { ...O, root: '1bad' })).toThrow(DataError);
  });

  it('turns CSV into objects with types, or lists without a header', () => {
    expect(parseData('csv', 'name,age,ok\nAda,36,true\nBob,,false', O)).toEqual([{ name: 'Ada', age: 36, ok: true }, { name: 'Bob', age: null, ok: false }]);
    expect(parseData('csv', 'a,b\n1,2', { ...O, header: false, types: false })).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseData('csv', 'id\n12345678901234567890', O)).toEqual([{ id: '12345678901234567890' }]);
  });

  it('writes CSV with the chosen delimiter, quoting where needed', () => {
    const rows = [{ a: 'x;y', b: 'say "hi"' }, { a: 'z' }];
    expect(stringifyData('csv', rows, { ...O, delimiter: ';' })).toBe('a;b\n"x;y";"say ""hi"""\nz;');
    expect(stringifyData('csv', rows, { ...O, header: false })).toBe('x;y,"say ""hi"""\nz,');
    expect(() => stringifyData('csv', 5 as unknown, O)).toThrow(DataError);
  });

  it('explains what TOML cannot hold', () => {
    expect(() => stringifyData('toml', [1, 2], O)).toThrow(/object at the top level/);
    expect(stringifyData('toml', { a: 1, skip: null, t: { b: 'x' } }, O)).toBe('a = 1\n\n[t]\nb = "x"');
  });

  it('reports bad input with the format name', () => {
    expect(() => parseData('json', '{', O)).toThrow(/Not valid JSON/);
    expect(() => parseData('toml', 'a = ', O)).toThrow(/Not valid TOML/);
    expect(() => parseData('xml', '<a><b></a>', O)).toThrow(/Not valid XML/);
    expect(() => parseData('yaml', 'a: [1', O)).toThrow(/Not valid YAML/);
    expect(() => parseData('json', '   ', O)).toThrow(/Paste or type/);
    expect(() => parseData('json', 'x'.repeat(500_001), O)).toThrow(/too large/);
  });

  it('refuses alias bombs and keeps merge keys working', () => {
    const bomb = 'a: &a [x,x,x,x,x,x,x,x,x,x]\n' + Array.from({ length: 12 }, (_, i) => `b${i}: &b${i} [${i ? `*b${i - 1},*b${i - 1},*b${i - 1}` : '*a,*a,*a'}]`).join('\n');
    expect(() => parseData('yaml', bomb, O)).toThrow(DataError);
    expect(parseData('yaml', 'base: &b {x: 1}\nuse:\n  <<: *b\n  y: 2', O)).toEqual({ base: { x: 1 }, use: { x: 1, y: 2 } });
  });

  it('indents with 4 spaces or tabs', () => {
    expect(convertData('json', 'json', '{"a":{"b":1}}', { ...O, indent: 4 })).toBe('{\n    "a": {\n        "b": 1\n    }\n}');
    expect(convertData('json', 'json', '{"a":1}', { ...O, indent: 0 })).toBe('{\n\t"a": 1\n}');
  });

  it('leaves the XML declaration and processing instructions out of the data', () => {
    expect(parseData('xml', '<?xml version="1.0" encoding="UTF-8"?><?pi x?><a>1</a>', O)).toEqual({ a: 1 });
  });

  it('keeps zero-padded, hex and exponent values as text when reading XML', () => {
    expect(parseData('xml', '<a><zip>00501</zip><h>0x10</h><e>1e3</e><n>12</n></a>', O)).toEqual({ a: { zip: '00501', h: '0x10', e: '1e3', n: 12 } });
  });

  it('refuses keys that cannot be XML names instead of writing broken markup', () => {
    expect(() => stringifyData('xml', [{ 'first name': 1 }], O)).toThrow(/must start with a letter/);
    expect(() => stringifyData('xml', { a: { 'x><evil/><y': 1 } }, O)).toThrow(DataError);
    expect(() => stringifyData('xml', { a: { '@_x"><evil/>': '1' } }, O)).toThrow(DataError);
    expect(() => stringifyData('xml', { a: { '@_x': { y: 1 } } }, O)).toThrow(DataError);
    expect(() => stringifyData('xml', { a: { '@_x': '1' } }, { ...O, attributes: false })).toThrow(DataError);
    expect(stringifyData('xml', { a: { '@_x': '1', '#text': 'hi' } }, O)).toBe('<a x="1">hi</a>');
  });

  it('writes dates as ISO text in XML and CSV, and keeps TOML dates as dates', () => {
    const v = parseData('toml', 'when = 1979-05-27T07:32:00Z\nd = 1979-05-27', O) as Record<string, unknown>;
    expect(stringifyData('csv', [v], O)).toBe('when,d\n1979-05-27T07:32:00.000Z,1979-05-27');
    expect(stringifyData('xml', v, { ...O, root: 'r' })).toContain('<when>1979-05-27T07:32:00.000Z</when>');
    expect(stringifyData('toml', v, O)).toContain('when = 1979-05-27T07:32:00.000Z');
  });

  it('does not lose a __proto__ key and refuses nulls inside TOML lists', () => {
    const v = JSON.parse('{"__proto__": {"x": 1}, "a": 1}') as unknown;
    expect(stringifyData('toml', v, O)).toContain('[__proto__]');
    expect(({} as { x?: number }).x).toBeUndefined();
    expect(() => stringifyData('toml', { a: [1, null, 2] }, O)).toThrow(/empty value inside a list/);
  });

  it('tells an undefined alias from an alias bomb', () => {
    expect(() => parseData('yaml', 'a: *nope', O)).toThrow(/Unresolved alias/);
  });

  it('guesses the format quickly even for whitespace-heavy or huge text', () => {
    const t = performance.now();
    expect(detectFormat('a' + '\n'.repeat(100_000) + 'x')).not.toBeUndefined();
    expect(detectFormat(' \n'.repeat(100_000))).toBeNull();
    expect(detectFormat('x'.repeat(600_000))).toBeNull();
    expect(performance.now() - t).toBeLessThan(1500);
  });

  it('guesses the format of pasted text', () => {
    expect(detectFormat('{"a":1}')).toBe('json');
    expect(detectFormat('<a/>')).toBe('xml');
    expect(detectFormat('title = "x"\n[owner]\nname = "y"')).toBe('toml');
    expect(detectFormat('a: 1\nb:\n  - x')).toBe('yaml');
    expect(detectFormat('a,b\n1,2')).toBe('csv');
    expect(detectFormat('')).toBeNull();
  });
});
