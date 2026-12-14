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

describe('slug, readability and extra counts', () => {
  it('makes URL slugs', async () => {
    const { convertCase, slugify } = await import('./text');
    expect(slugify('  Héllo, Wörld! Straße & Co. ')).toBe('hello-world-strasse-co');
    expect(convertCase('One Two\nThree  Four', 'slug')).toBe('one-two\nthree-four');
    expect(slugify('日本語 テスト')).toBe('日本語-テスト');
    expect(slugify('हिन्दी')).toBe('हिन्दी');
    expect(slugify('GROẞ')).toBe('gross');
    expect(slugify("don't stop")).toBe('dont-stop');
    expect(slugify('한국어').normalize('NFC')).toBe('한국어');
  });
  it('scores readability and handles little text', async () => {
    const { readability, syllables } = await import('./text');
    expect(readability('Hi there.')).toBeNull();
    const easy = readability('The cat sat on the mat. The dog ran to the park. We all had fun.')!;
    const hard = readability('Notwithstanding considerable organizational complexity, institutional communication necessitates comprehensive documentation.')!;
    expect(easy.ease).toBeGreaterThan(hard.ease);
    expect(easy.grade).toBeLessThan(hard.grade);
    expect(syllables('beautiful')).toBe(3);
    expect(syllables('the')).toBe(1);
  });
  it('counts unique words, paragraphs, speaking time and bytes', async () => {
    const { stats } = await import('./text');
    const s = stats('a b a\n\nc é');
    expect(s.uniqueWords).toBe(4);
    expect(s.paragraphs).toBe(2);
    expect(s.bytes).toBe(11);
    expect(s.speakingMinutes).toBe(1);
  });
});
