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

  it('guesses the format of pasted text', () => {
    expect(detectFormat('{"a":1}')).toBe('json');
    expect(detectFormat('<a/>')).toBe('xml');
    expect(detectFormat('title = "x"\n[owner]\nname = "y"')).toBe('toml');
    expect(detectFormat('a: 1\nb:\n  - x')).toBe('yaml');
    expect(detectFormat('a,b\n1,2')).toBe('csv');
    expect(detectFormat('')).toBeNull();
  });
});
