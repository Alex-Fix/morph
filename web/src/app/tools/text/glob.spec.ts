import { describe, expect, it } from 'vitest';
import { GlobError, compileGlob, runGlobs } from './glob';

const o = { dot: false, caseSensitive: true, matchBase: false };
const m = (p: string, path: string, opts = o) => compileGlob(p, opts).test(path);

describe('glob', () => {
  it('star stays in one folder, double star crosses folders', () => {
    expect(m('src/*.ts', 'src/a.ts')).toBe(true);
    expect(m('src/*.ts', 'src/x/a.ts')).toBe(false);
    expect(m('src/**/*.ts', 'src/x/y/a.ts')).toBe(true);
    expect(m('src/**/*.ts', 'src/a.ts')).toBe(true);
    expect(m('**/a.ts', 'a.ts')).toBe(true);
    expect(m('src/**', 'src/x/y.txt')).toBe(true);
  });
  it('question mark and classes', () => {
    expect(m('a?.txt', 'ab.txt')).toBe(true);
    expect(m('a?.txt', 'a/.txt')).toBe(false);
    expect(m('file[0-9].js', 'file7.js')).toBe(true);
    expect(m('file[!0-9].js', 'file7.js')).toBe(false);
    expect(m('file[!0-9].js', 'fileX.js')).toBe(true);
  });
  it('braces, including nested', () => {
    expect(m('*.{png,jpg}', 'a.jpg')).toBe(true);
    expect(m('*.{png,jpg}', 'a.gif')).toBe(false);
    expect(m('{a,b{1,2}}.txt', 'b2.txt')).toBe(true);
    expect(m('{a,b{1,2}}.txt', 'b3.txt')).toBe(false);
  });
  it('dot files need the dot option', () => {
    expect(m('*', '.env')).toBe(false);
    expect(m('*', '.env', { ...o, dot: true })).toBe(true);
    expect(m('**/*.js', 'src/.hidden/a.js')).toBe(false);
    expect(m('**/*.js', 'src/.hidden/a.js', { ...o, dot: true })).toBe(true);
    expect(m('.*', '.env')).toBe(true);
  });
  it('case and match-base options', () => {
    expect(m('*.TXT', 'a.txt')).toBe(false);
    expect(m('*.TXT', 'a.txt', { ...o, caseSensitive: false })).toBe(true);
    expect(m('*.js', 'src/a.js')).toBe(false);
    expect(m('*.js', 'src/a.js', { ...o, matchBase: true })).toBe(true);
  });
  it('escapes regex characters and backslashes', () => {
    expect(m('a+b(1).txt', 'a+b(1).txt')).toBe(true);
    expect(m('a\\*b', 'a*b')).toBe(true);
    expect(m('a\\*b', 'axb')).toBe(false);
  });
  it('folder patterns', () => {
    expect(m('build/', 'build/out.js')).toBe(true);
    expect(m('/dist', 'dist')).toBe(true);
    expect(m('/dist', 'x/dist')).toBe(false);
  });
  it('normalizes path separators', () => {
    expect(m('src/*.ts', 'src\\a.ts')).toBe(true);
    expect(m('src/*.ts', './src/a.ts')).toBe(true);
  });
  it('applies patterns in order with negation', () => {
    const r = runGlobs('**/*.ts\n!**/*.spec.ts\n# a comment', 'a.ts\na.spec.ts\nb.js', o);
    expect(r.rows.map((x) => [x.path, x.matched, x.by])).toEqual([['a.ts', true, '**/*.ts'], ['a.spec.ts', false, null], ['b.js', false, null]]);
    expect(r.matched).toBe(1);
  });
  it('limits patterns and paths and guards huge brace expansion', () => {
    expect(() => runGlobs('x\n'.repeat(101), 'a', o)).toThrow(GlobError);
    expect(runGlobs('*', 'a\n'.repeat(6000), o).truncated).toBe(true);
    expect(() => compileGlob('{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}{a,b}', o)).toThrow(GlobError);
  });
  it('treats escaped letters literally, folder patterns at any depth, and never backtracks badly', () => {
    expect(m('\\w', 'z')).toBe(false);
    expect(m('\\w', 'w')).toBe(true);
    expect(m('build/', 'a/build/x')).toBe(true);
    expect(m('build/', 'a/build/x', { ...o, matchBase: true })).toBe(true);
    expect(m('/build/', 'a/build/x')).toBe(false);
    expect(m('[a\\]b]', ']')).toBe(true);
    const t = Date.now();
    expect(m('a*a*a*a*a*a*a*b', 'a'.repeat(3000))).toBe(false);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
