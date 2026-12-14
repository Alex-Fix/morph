import { describe, expect, it } from 'vitest';
import { convertCase, stats, words } from './text';
import { DiffError, diffLines, sideBySide, summary, wordSegments } from './diff';
import { runRegex, RegexError } from './regex';

describe('case', () => {
  it('splits camel and punctuation', () => {
    expect(words('helloWorld_foo-bar HTTPServer')).toEqual(['hello', 'World', 'foo', 'bar', 'HTTP', 'Server']);
  });
  it('converts', () => {
    expect(convertCase('hello big world', 'camel')).toBe('helloBigWorld');
    expect(convertCase('hello big world', 'pascal')).toBe('HelloBigWorld');
    expect(convertCase('helloBigWorld', 'snake')).toBe('hello_big_world');
    expect(convertCase('helloBigWorld', 'kebab')).toBe('hello-big-world');
    expect(convertCase('helloBigWorld', 'constant')).toBe('HELLO_BIG_WORLD');
    expect(convertCase('hello big world', 'title')).toBe('Hello Big World');
    expect(convertCase('HELLO. there! ok', 'sentence')).toBe('Hello. There! Ok');
  });
  it('keeps lines separate', () => {
    expect(convertCase('a b\nc d', 'snake')).toBe('a_b\nc_d');
  });
});

describe('stats', () => {
  it('counts', () => {
    const s = stats('Hello world. Bye!\nNext');
    expect(s.words).toBe(4);
    expect(s.lines).toBe(2);
    expect(s.sentences).toBe(3);
  });
  it('handles empty and emoji', () => {
    expect(stats('').words).toBe(0);
    expect(stats('😀').characters).toBe(1);
  });
});

describe('diff', () => {
  it('finds changes', () => {
    const d = diffLines('a\nb\nc', 'a\nx\nc');
    expect(summary(d)).toEqual({ added: 1, removed: 1 });
    expect(d.map((l) => l.kind)).toEqual(['same', 'del', 'add', 'same']);
  });
  it('identical and empty', () => {
    expect(summary(diffLines('a\nb', 'a\nb'))).toEqual({ added: 0, removed: 0 });
    expect(summary(diffLines('', 'a\nb'))).toEqual({ added: 2, removed: 0 });
  });
  it('ignores CRLF differences', () => {
    expect(summary(diffLines('a\r\nb', 'a\nb'))).toEqual({ added: 0, removed: 0 });
  });
  it('rejects huge input', () => {
    expect(() => diffLines('x\n'.repeat(2500), 'y')).toThrow(DiffError);
  });
});

describe('regex', () => {
  it('matches with groups', () => {
    const r = runRegex('(\\d+)-(\\d+)', '', 'a 1-2 b 33-44');
    expect(r.matches.map((m) => m.text)).toEqual(['1-2', '33-44']);
    expect(r.matches[1].groups).toEqual(['33', '44']);
  });
  it('reports bad patterns', () => {
    expect(() => runRegex('(', '', 'x')).toThrow(RegexError);
  });
  it('does not loop on empty matches and caps results', () => {
    expect(runRegex('x*', '', 'abc').matches.length).toBe(4);
    expect(runRegex('a', '', 'a'.repeat(900)).truncated).toBe(true);
  });
});

describe('word diff and side by side', () => {
  it('marks the words that changed', () => {
    const w = wordSegments('the quick brown fox', 'the slow brown fox')!;
    expect(w.left.filter((s) => s.changed).map((s) => s.text)).toEqual(['quick']);
    expect(w.right.filter((s) => s.changed).map((s) => s.text)).toEqual(['slow']);
    expect(w.left.map((s) => s.text).join('')).toBe('the quick brown fox');
  });
  it('gives up on very long lines', () => {
    expect(wordSegments('a '.repeat(500), 'b '.repeat(500))).toBeNull();
    expect(wordSegments('alpha beta gamma', 'one two three four')).toBeNull();
  });
  it('pairs removed and added lines', () => {
    const rows = sideBySide(diffLines('a\nb c\nc', 'a\nb x\nc\nd'));
    expect(rows.map((r) => [r.left?.kind, r.right?.kind])).toEqual([['same', 'same'], ['del', 'add'], ['same', 'same'], [undefined, 'add']]);
    expect(rows[1].left?.segs?.some((x) => x.changed)).toBe(true);
    expect(rows[0].left?.segs).toEqual([{ text: 'a', changed: false }]);
    expect(rows[3].left).toBeNull();
    expect(rows[3].right?.n).toBe(4);
  });
});
