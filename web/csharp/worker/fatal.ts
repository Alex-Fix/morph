/** What .NET prints when it ends for a reason no code can catch: the only place where that reason is said. */

/** The garbage collector's last words. The runtime exits right after them. */
export const isOutOfMemory = (line: string): boolean => /could not allocate \d+u? bytes/i.test(line);

/** The reason in short ("System.Exception: boom", "StackOverflowException"), or null when the program just exited. */
export function fatalReason(lines: readonly string[]): string | null {
  const clean = lines.map((l) => l.replace(/^\[MONO\] /, '').trimEnd());
  let from = clean.lastIndexOf('Unhandled Exception:');
  if (from < 0) from = clean.lastIndexOf('Process terminated.');
  if (from < 0) return null;
  const reason: string[] = [];
  for (const line of clean.slice(from + 1)) {
    if (/^(\s+at |--- End of |\[ERROR\])/.test(line)) break;
    if (line) reason.push(line);
  }
  return reason.join('\n').slice(0, 5000);
}
