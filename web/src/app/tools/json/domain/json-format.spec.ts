import { describe, expect, it } from 'vitest';
import { describeJsonError, formatJson, lineColumn } from './json-format';

describe('formatJson', () => {
  const text = '{"a":1,"b":[1,2]}';
  it('pretty prints with 2 spaces', () => expect(formatJson({ text, mode: 'pretty', indent: 2 }).text).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}'));
  it('supports tab indent', () => expect(formatJson({ text, mode: 'pretty', indent: 'tab' }).text).toContain('\n\t"a"'));
  it('minifies', () => expect(formatJson({ text: '{ "a": 1,\n "b": [1, 2] }', mode: 'minify', indent: 2 }).text).toBe(text));
  it('reports byte sizes', () => {
    const r = formatJson({ text: '{"é":1}', mode: 'minify', indent: 2 });
    expect(r.inputBytes).toBe(8);
  });
  it('throws a ToolError for invalid JSON', () => {
    expect(() => formatJson({ text: '{oops', mode: 'pretty', indent: 2 })).toThrowError();
  });

  it('explains errors in plain words with the position, without echoing input', () => {
    const msg = (text: string) => {
      try {
        formatJson({ text, mode: 'pretty', indent: 2 });
      } catch (e) {
        return (e as Error).message;
      }
      return '';
    };
    expect(msg('')).toBe('Paste or choose some JSON to format it.');
    expect(msg('  \n')).toBe('Paste or choose some JSON to format it.');
    expect(msg('{"a": 1,\n  oops}')).toMatch(/^This is not valid JSON\. Check line 2, column \d+\.$/);
    expect(msg('{"a": ')).toContain('ends too early');
    expect(msg('not an image at all')).not.toContain('image');
  });
  it('reads the wording of each browser, and ignores input quoted in a message', () => {
    const d = (text: string, m: string) => describeJsonError(text, new SyntaxError(m));
    expect(d('{\n"a" 1}', "Expected ':' after property name in JSON at position 6 (line 2 column 5)")).toContain('line 2, column 5');
    expect(d('{\n"a" 1}', 'Unexpected token at position 7')).toBe('This is not valid JSON.');
    expect(d('x', 'JSON.parse: expected property name or \'}\' at line 3 column 9 of the JSON data')).toContain('line 3, column 9');
    expect(d('{"a": ', 'JSON.parse: unexpected end of data at line 1 column 7 of the JSON data')).toContain('ends too early');
    expect(d('{"a": ', 'JSON Parse error: Unexpected EOF')).toContain('ends too early');
    expect(d('{"a": ', 'Unexpected end of JSON input')).toContain('ends too early');
    expect(d('x end of input', 'Unexpected token \'x\', "x end of input" is not valid JSON')).toBe('This is not valid JSON.');
    expect(d('line 2 column 3', 'Unexpected token \'l\', "line 2 column 3" is not valid JSON')).toBe('This is not valid JSON.');
  });
  it('maps offsets to line and column', () => {
    expect(lineColumn('ab\ncd', 0)).toEqual({ line: 1, column: 1 });
    expect(lineColumn('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(lineColumn('ab', 99)).toEqual({ line: 1, column: 3 });
  });
});
