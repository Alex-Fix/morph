import { describe, expect, it } from 'vitest';
import { formatJson } from './json-format';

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
});
