import { LIMITS } from './js-model';

/** A stack line of the sandbox's own prelude (it is compiled under the name `<morph>`). */
const INTERNAL = /<morph>/;
const FRAME = /^\s+at /;
const NATIVE = /\(native\)\s*$/;

/**
 * The error as the visitor should read it: the sandbox's own frames are taken out, and native frames after the last
 * frame of the code (the prelude's console or timers calling in) are dropped. Long text is cut.
 */
export function trimStack(text: string, max: number = LIMITS.maxErrorChars): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => !(FRAME.test(l) && INTERNAL.test(l)));
  let lastUser = -1;
  lines.forEach((l, i) => {
    if (FRAME.test(l) && !NATIVE.test(l)) lastUser = i;
  });
  const kept = lines.filter((l, i) => !(i > lastUser && FRAME.test(l) && NATIVE.test(l) && lastUser >= 0));
  const result = kept.join('\n').replace(/\n+$/, '');
  return clip(result, max);
}

/** Cuts long text for the screen. */
export function clip(text: string, max: number = LIMITS.maxValueChars): string {
  return text.length > max ? `${text.slice(0, max)}… (${text.length - max} more characters)` : text;
}

/** The engine's error when the memory limit was hit. */
export function isMemoryError(error: string): boolean {
  return /^InternalError: out of memory/.test(error);
}

/** The engine's error for an import (static or import()): no module loader is set, so every import fails like this. */
export function isImportError(error: string): boolean {
  return /could not load module '/.test(error);
}

/** The browser's own error when its stack ran out (Chrome and Safari: a RangeError; Firefox: an InternalError, "too much recursion"). */
export function isStackOverflow(e: unknown): boolean {
  return e instanceof Error && ((e instanceof RangeError && /call stack/i.test(e.message)) || /too much recursion/.test(e.message));
}
