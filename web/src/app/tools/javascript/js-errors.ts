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
  return /^ReferenceError: could not load module '/.test(error);
}

/** Line and column of the first stack frame in the code itself, or null. */
function errorPosition(error: string): [number, number] | null {
  const m = /^\s+at <main>:(\d+):(\d+)/m.exec(error);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Code that compiles neither as a script nor as a module has two syntax errors, and one of them may only say that the
 * code is of the other kind (a script stops at the first top-level `await` or `export`). A mistake stops both, so the
 * error further on is the real one. On the same line, "unexpected 'await' keyword" says more than the script's error.
 */
export function moduleErrorIsReal(scriptError: string, moduleError: string): boolean {
  const s = errorPosition(scriptError);
  const m = errorPosition(moduleError);
  if (!s || !m) return false;
  if (s[0] !== m[0]) return m[0] > s[0];
  return m[1] > s[1] || /^SyntaxError: unexpected 'await' keyword/.test(moduleError);
}

/** A failure of the engine itself (a WebAssembly trap or the browser's stack running out), after which the instance cannot be trusted. */
export function isEngineTrap(e: unknown): boolean {
  return e instanceof WebAssembly.RuntimeError || isStackOverflow(e);
}

/** The browser's own error when its stack ran out (Chrome and Safari: a RangeError; Firefox: an InternalError, "too much recursion"). */
export function isStackOverflow(e: unknown): boolean {
  return e instanceof Error && ((e instanceof RangeError && /call stack/i.test(e.message)) || /too much recursion/.test(e.message));
}
