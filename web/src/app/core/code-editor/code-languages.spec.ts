import { describe, expect, it } from 'vitest';
import { CODE_LANGUAGES, indentWidth, loadLanguage } from './code-languages';
import { highlight } from './code-highlight';

describe('code languages', () => {
  it('loads each pack as an extension with a parser', async () => {
    for (const lang of CODE_LANGUAGES) {
      const support = await loadLanguage(lang);
      expect(support.extension, lang).toBeTruthy();
      expect(support.language.parser.parse('x').length, lang).toBe(1);
    }
  });
  it('indents Python and C# by 4, JavaScript and SQL by 2', () => {
    expect(indentWidth('python')).toBe(4);
    expect(indentWidth('csharp')).toBe(4);
    expect(indentWidth('sql')).toBe(2);
    expect(indentWidth('javascript')).toBe(2);
  });
  it('highlights JavaScript keywords, strings, numbers, comments, calls and class names', async () => {
    const code = 'class A {}\n// note\nconst f = (x) => console.log("hi", 42, `t`);\n';
    const parts = await highlight(code, 'javascript');
    expect(parts.map((p) => p.text).join('')).toBe(code);
    const cls = (t: string) => parts.find((p) => p.text === t)?.cls;
    expect(cls('class')).toBe('tok-keyword');
    expect(cls('const')).toBe('tok-keyword');
    expect(cls('"hi"')).toBe('tok-string');
    expect(cls('42')).toBe('tok-number');
    expect(cls('// note')).toBe('tok-comment');
    expect(cls('log')).toBe('tok-function');
    expect(cls('A')).toBe('tok-type');
  });
  it('highlights C# keywords, strings, numbers and comments', async () => {
    const code = '// note\npublic class A { string s = $"hi {1}"; string p = @"c:\\x"; int n = 42; }\n';
    const parts = await highlight(code, 'csharp');
    expect(parts.map((p) => p.text).join('')).toBe(code);
    const cls = (t: string) => parts.find((p) => p.text === t)?.cls;
    expect(cls('public')).toBe('tok-keyword');
    expect(cls('42')).toBe('tok-number');
    expect(cls('// note')).toBe('tok-comment');
    expect(parts.find((p) => p.text.includes('c:'))?.cls).toBe('tok-string');
  });
  it('highlights Python keywords, strings, numbers, comments, calls and class names', async () => {
    const code = 'def f(x):\n    # note\n    return print("hi", 42)\nclass A: pass\n';
    const parts = await highlight(code, 'python');
    expect(parts.map((p) => p.text).join('')).toBe(code);
    const cls = (t: string) => parts.find((p) => p.text === t)?.cls;
    expect(cls('def')).toBe('tok-keyword');
    expect(cls('"hi"')).toBe('tok-string');
    expect(cls('42')).toBe('tok-number');
    expect(cls('# note')).toBe('tok-comment');
    expect(cls('print')).toBe('tok-function');
    expect(cls('f')).toBe('tok-function');
    expect(cls('A')).toBe('tok-type');
  });
  it('highlights SQLite SQL', async () => {
    const parts = await highlight("SELECT name, count(*) FROM t WHERE id = 3 -- c\n", 'sql');
    const cls = (t: string) => parts.find((p) => p.text.trim() === t)?.cls;
    expect(cls('SELECT')).toBe('tok-keyword');
    expect(cls('3')).toBe('tok-number');
    expect(cls('-- c')).toBe('tok-comment');
  });
});
