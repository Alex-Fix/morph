import { LIMITS } from './python-model';

/** Python frames that belong to the sandbox, not to the code: the runner script and Pyodide's own helpers. */
const INTERNAL_FILE = /^\s*File "(?:<morph-runner>|\/lib\/python[^"]*\/_pyodide\/[^"]*|\/lib\/python[^"]*\/pyodide\/[^"]*)", line \d+/;
const FRAME_START = /^\s*File "/;

/**
 * Takes the sandbox's own frames out of a traceback, so the visitor sees their code and the error only.
 * A frame is its "File ..." line and the indented lines under it (the source line and the ^^^^ marks).
 */
export function trimTraceback(text: string, max: number = LIMITS.maxErrorChars): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    if (FRAME_START.test(line)) skipping = INTERNAL_FILE.test(line);
    else if (skipping && !/^\s/.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  let result = out.join('\n').replace(/\n+$/, '');
  // A header with no frame left reads oddly; keep it only when frames follow.
  if (/^Traceback \(most recent call last\):\n(?!\s)/.test(result)) result = result.replace(/^Traceback \(most recent call last\):\n/, '');
  return result.length > max ? `${result.slice(0, max)}\n… (${result.length - max} more characters)` : result;
}

/** The name of a module that could not be imported ("No module named 'numpy.linalg'" gives "numpy"), or null. */
export function missingModule(error: string): string | null {
  const m = /ModuleNotFoundError: No module named '([A-Za-z_][\w.]*)'/.exec(error);
  return m ? m[1].split('.')[0] : null;
}

/** Cuts a long repr for the screen. */
export function clip(text: string, max: number = LIMITS.maxValueChars): string {
  return text.length > max ? `${text.slice(0, max)}… (${text.length - max} more characters)` : text;
}
