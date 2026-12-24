import { I18n } from '../i18n/i18n.service';
import { NOT_TEXT, looksBinary } from './text-guard';

/** Enough for `looksBinary`, which looks at the first 8192 characters: one takes at most four bytes. */
const HEAD_BYTES = 32 * 1024;

export type FileProblemKind = 'empty' | 'too-large' | 'not-text' | 'unreadable';

/** Why a file was not opened. It never holds the name or the content of the file. */
export class FileProblem extends Error {
  constructor(readonly kind: FileProblemKind, readonly limit = 0) {
    super(kind);
  }
}

/**
 * The text of a file that has to be text, else a `FileProblem`. The start is checked first, so a large photo is refused without
 * reading all of it. Whether the text makes sense for the tool is not checked: a file with mistakes opens, so they can be fixed.
 */
export async function readTextFile(file: File, limit = Infinity): Promise<string> {
  if (file.size === 0) throw new FileProblem('empty');
  if (file.size > limit) throw new FileProblem('too-large', limit);
  const head = await textOf(file.slice(0, HEAD_BYTES));
  // A PDF can start with a long stretch of plain text, but always says what it is.
  if (looksBinary(head) || head.startsWith('%PDF-')) throw new FileProblem('not-text');
  return file.size <= HEAD_BYTES ? head : textOf(file);
}

/** For a tool that takes any file: only whether it can be read. A dropped folder, for example, cannot. */
export async function checkReadable(file: File): Promise<File> {
  try {
    await file.slice(0, 1).arrayBuffer();
    return file;
  } catch {
    throw new FileProblem('unreadable');
  }
}

async function textOf(blob: Blob): Promise<string> {
  try {
    return await blob.text();
  } catch {
    throw new FileProblem('unreadable');
  }
}

export function fileProblemText(i18n: I18n, e: unknown): string {
  switch (e instanceof FileProblem ? e.kind : 'unreadable') {
    case 'empty': return i18n.t('That file is empty.');
    case 'too-large': return i18n.t('This file is too large (limit {n} MB).', { n: Math.round((e as FileProblem).limit / 1_000_000) });
    case 'not-text': return i18n.t(NOT_TEXT);
    case 'unreadable': return i18n.t('This file could not be read.');
  }
}

/**
 * Asks before a file replaces text the person changed. `before` is what the page put there itself: the example or the last file.
 * A text box turns every line end into \n, which is not a change.
 */
export function mayReplaceText(i18n: I18n, win: Window | null, now: string, before: string, name: string): boolean {
  const lines = (s: string) => s.replace(/\r\n?/g, '\n');
  if (now.trim() === '' || lines(now) === lines(before)) return true;
  return !!win?.confirm(i18n.t('You changed the text. Replace it with “{name}”?', { name }));
}
