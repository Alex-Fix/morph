const MAX_MESSAGE = 500;

/** Reduce an error to a short message that cannot carry paths, file names or content. */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/[A-Za-z]:\\[^\s'"]*/g, '[path]') // windows paths
    .replace(/(?:\/[^\s'"/]+){2,}/g, '[path]') // unix paths
    .replace(/\b[\w.-]+\.[A-Za-z0-9]{1,5}\b/g, '[file]') // anything that looks like name.ext
    .replace(/"[^"]*"|'[^']*'/g, '[text]') // quoted snippets could be content
    .slice(0, MAX_MESSAGE);
}

export function errorType(error: unknown): string {
  const raw = error instanceof Error ? ((error as { kind?: string }).kind ?? error.name) : 'unknown';
  return raw.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 64) || 'unknown';
}

/** Lower-case extension without dot, or 'none'. The file name itself is discarded. */
export function extensionOf(fileName: string): string {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(fileName);
  return m ? m[1].toLowerCase() : 'none';
}
