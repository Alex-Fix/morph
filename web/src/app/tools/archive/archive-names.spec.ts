import { describe, expect, it } from 'vitest';
import { cleanPath, downloadName, uniquePaths } from './archive-names';

describe('cleanPath', () => {
  it('keeps a plain relative path as it is', () => expect(cleanPath('docs/readme.txt')).toEqual({ path: 'docs/readme.txt', cleaned: false }));
  it('drops ".." parts (path traversal)', () => expect(cleanPath('../../etc/passwd')).toEqual({ path: 'etc/passwd', cleaned: true }));
  it('drops ".." in the middle', () => expect(cleanPath('a/../../b.txt').path).toBe('a/b.txt'));
  it('removes an absolute start', () => expect(cleanPath('/etc/passwd')).toEqual({ path: 'etc/passwd', cleaned: true }));
  it('removes a drive letter', () => expect(cleanPath('C:\\Windows\\system32\\x.dll')).toEqual({ path: 'Windows/system32/x.dll', cleaned: true }));
  it('turns backslashes into folders', () => expect(cleanPath('a\\b.txt')).toEqual({ path: 'a/b.txt', cleaned: true }));
  it('replaces control and direction-changing characters', () => {
    const r = cleanPath('inv\u202Egpj.exe\u0000\u0007');
    expect(r.cleaned).toBe(true);
    expect(r.path).not.toMatch(/[\u0000-\u001f\u202e]/);
  });
  it('removes zero-width characters', () => expect(cleanPath('a\u200Bb.txt').path).toBe('a_b.txt'));
  it('prefixes reserved device names and strips reserved characters', () => {
    expect(cleanPath('con.txt').path).toBe('_con.txt');
    expect(cleanPath('a:b*c?.txt').path).toBe('a_b_c_.txt');
  });
  it('gives an empty or only-dots name a placeholder', () => {
    expect(cleanPath('').path).toBe('file');
    expect(cleanPath('../..').path).toBe('file');
  });
  it('is not confused by repeated calls (no regex state)', () => {
    for (let i = 0; i < 4; i++) expect(cleanPath('a\u0001b').cleaned).toBe(true);
  });
});

describe('hidden characters and length', () => {
  it('replaces tag characters, fillers and joiners', () => {
    for (const c of ['\u{E0041}', '\u034f', '\u115f', '\u1160', '\u3164', '\uffa0']) {
      const r = cleanPath(`a${c}b.txt`);
      expect(r.path).toBe('a_b.txt');
      expect(r.cleaned).toBe(true);
    }
  });
  it('caps the path at 240 bytes of UTF-8 and keeps the file name and extension', () => {
    const r = cleanPath(`${'é'.repeat(90)}/`.repeat(5) + 'é'.repeat(5000) + '.txt');
    expect(new TextEncoder().encode(r.path).length).toBeLessThanOrEqual(240);
    expect(r.path.endsWith('.txt')).toBe(true);
    expect(r.cleaned).toBe(true);
    expect(cleanPath('x'.repeat(100 * 1024)).path.length).toBeLessThanOrEqual(240);
  });
  it('reports a name with nothing left as empty', () => expect(cleanPath('./').empty).toBe(true));
});

describe('uniquePaths', () => {
  it('treats canonically equal names as the same', () => expect(uniquePaths(['\u00e9.txt', 'e\u0301.txt'])[1]).toBe('e\u0301 (2).txt'));
  it('numbers clashes and ignores case', () => expect(uniquePaths(['a/x.txt', 'a/X.txt', 'a/x.txt', 'b.txt'])).toEqual(['a/x.txt', 'a/X (2).txt', 'a/x (3).txt', 'b.txt']));
});

describe('downloadName', () => {
  it('uses only the last part and makes it safe', () => {
    expect(downloadName('a/b/report.pdf')).toBe('report.pdf');
    expect(downloadName('a/.hidden')).toBe('.hidden');
    expect(downloadName('.gitignore')).toBe('.gitignore');
    expect(downloadName('..sneaky')).toBe('sneaky');
  });
});
