import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18n } from '../i18n/i18n.service';
import { FileProblem, checkReadable, fileProblemText, mayReplaceText, readTextFile } from './text-file';

const file = (...parts: BlobPart[]) => new File(parts, 'x.txt');
const problem = (f: File, limit?: number) => readTextFile(f, limit).then(() => 'opened', (e: FileProblem) => e.kind);
const unreadable = () => {
  const f = file('abc');
  const no = async () => { throw new DOMException('gone', 'NotFoundError'); };
  f.slice = () => Object.assign(new Blob(['a']), { text: no, arrayBuffer: no });
  return f;
};

describe('readTextFile', () => {
  it('reads short and long text, in any script, also with a character cut at the end of the first part', async () => {
    const long = 'a' + 'є'.repeat(40_000);
    expect(await readTextFile(file('Привіт, 你好 😀\r\n'))).toBe('Привіт, 你好 😀\r\n');
    expect(await readTextFile(file(long))).toBe(long);
  });

  it('opens text with mistakes', async () => {
    expect(await readTextFile(file('{"a": '))).toBe('{"a": ');
  });

  it('refuses PNG, PDF, ZIP and UTF-16', async () => {
    const bytes = (...b: number[]) => file(new Uint8Array(b));
    expect(await problem(bytes(0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49))).toBe('not-text');
    expect(await problem(bytes(0x50, 0x4b, 3, 4, 20, 0, 0, 0, 8, 0))).toBe('not-text');
    expect(await problem(bytes(0xff, 0xfe, 0x61, 0, 0x62, 0))).toBe('not-text');
    expect(await problem(file('%PDF-1.7\n' + '% plain text\n'.repeat(5000), new Uint8Array(50)))).toBe('not-text');
  });

  it('refuses empty, too large and unreadable files', async () => {
    expect(await problem(file())).toBe('empty');
    expect(await problem(file('abcd'), 3)).toBe('too-large');
    expect(await problem(file('abc'), 3)).toBe('opened');
    expect(await problem(unreadable())).toBe('unreadable');
  });

  it('does not read all of a large file that is not text', async () => {
    const f = file(new Uint8Array(200_000));
    const all = vi.spyOn(f, 'text');
    const part = vi.spyOn(f, 'slice');
    expect(await problem(f)).toBe('not-text');
    expect(all).not.toHaveBeenCalled();
    expect(part.mock.calls).toEqual([[0, 32768]]);
  });
});

it('checkReadable takes any file that can be read', async () => {
  const photo = file(new Uint8Array(10));
  expect(await checkReadable(photo)).toBe(photo);
  await expect(checkReadable(unreadable())).rejects.toMatchObject({ kind: 'unreadable' });
});

it('fileProblemText names the limit, and has a text for an error it does not know', () => {
  const i18n = TestBed.inject(I18n);
  expect(fileProblemText(i18n, new FileProblem('too-large', 2 * 1024 * 1024))).toBe('This file is too large (limit 2 MB).');
  expect(fileProblemText(i18n, new Error('secret'))).toBe('This file could not be read.');
});

describe('mayReplaceText', () => {
  afterEach(() => vi.restoreAllMocks());
  it('asks only when the person changed the text', () => {
    const i18n = TestBed.inject(I18n);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(mayReplaceText(i18n, window, ' \n', 'old', 'a.md')).toBe(true);
    expect(mayReplaceText(i18n, window, 'a\nb', 'a\r\nb', 'a.md')).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(mayReplaceText(i18n, window, 'mine', 'old', 'a.md')).toBe(false);
    confirm.mockReturnValue(true);
    expect(mayReplaceText(i18n, window, 'mine', 'old', 'a.md')).toBe(true);
  });
});
