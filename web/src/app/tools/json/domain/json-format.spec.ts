import { describe, expect, it } from 'vitest';
import { formatJson, lineColumn } from './json-format';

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
    expect(msg('')).toBe('Paste or open some JSON to format it.');
    expect(msg('  \n')).toBe('Paste or open some JSON to format it.');
    expect(msg('{"a": 1,\n  oops}')).toMatch(/^This is not valid JSON\. Check line 2, column \d+\.$/);
    expect(msg('{"a": ')).toContain('ends too early');
    expect(msg('not an image at all')).not.toContain('image');
  });
  it('maps offsets to line and column', () => {
    expect(lineColumn('ab\ncd', 0)).toEqual({ line: 1, column: 1 });
    expect(lineColumn('ab\ncd', 4)).toEqual({ line: 2, column: 2 });
    expect(lineColumn('ab', 99)).toEqual({ line: 1, column: 3 });
  });
});
