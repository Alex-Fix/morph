import { describe, expect, it } from 'vitest';
import { highlight } from './code-highlight';
import { classifyTracebackLine } from './python-traceback';

const classes = async (text: string) => {
  const parts = await highlight(text, 'python-traceback');
  expect(parts.map((p) => p.text).join('')).toBe(text);
  return parts.filter((p) => p.cls).map((p) => [p.cls, p.text.trim()]);
};

describe('Python traceback highlighting', () => {
  it('marks the header, each frame and the exception type in nested calls', async () => {
    const tb = 'Traceback (most recent call last):\n  File "<main>", line 3, in <module>\n    f()\n  File "<main>", line 2, in f\n    return 1 / 0\n           ~~^~~\nZeroDivisionError: division by zero';
    expect(await classes(tb)).toEqual([
      ['tok-keyword', 'Traceback (most recent call last):'],
      ['tok-keyword', 'File'], ['tok-string', '"<main>"'], ['tok-number', '3'], ['tok-function', '<module>'],
      ['tok-keyword', 'File'], ['tok-string', '"<main>"'], ['tok-number', '2'], ['tok-function', 'f'],
      ['tok-meta', '~~^~~'],
      ['tok-invalid', 'ZeroDivisionError: division by zero'],
    ]);
  });
  it('handles a syntax error with a caret line and no function name', async () => {
    const tb = '  File "<main>", line 1\n    print("a"\n         ^\nSyntaxError: \'(\' was never closed';
    expect(await classes(tb)).toEqual([
      ['tok-keyword', 'File'], ['tok-string', '"<main>"'], ['tok-number', '1'],
      ['tok-meta', '^'],
      ['tok-invalid', "SyntaxError: '(' was never closed"],
    ]);
  });
  it('marks a bare exception, dotted names and chained headers; the echoed code stays plain', async () => {
    expect(await classes('SystemExit: 3')).toEqual([['tok-invalid', 'SystemExit: 3']]);
    expect(await classes('KeyboardInterrupt')).toEqual([['tok-invalid', 'KeyboardInterrupt']]);
    expect(await classes('json.decoder.JSONDecodeError: Expecting value')).toEqual([['tok-invalid', 'json.decoder.JSONDecodeError: Expecting value']]);
    expect(await classes('During handling of the above exception, another exception occurred:')).toEqual([['tok-keyword', 'During handling of the above exception, another exception occurred:']]);
    expect(classifyTracebackLine('    x = "File"')).toBe('other');
    expect(classifyTracebackLine('Did you mean: print?')).toBe('other');
  });

  it('classifies a long marker line in linear time (no catastrophic backtracking)', () => {
    const line = '    ' + '^'.repeat(20_000) + 'x';
    const t = performance.now();
    expect(classifyTracebackLine(line)).toBe('other');
    expect(classifyTracebackLine('    ' + '^~'.repeat(10_000))).toBe('marker');
    expect(performance.now() - t).toBeLessThan(50);
  });
});
