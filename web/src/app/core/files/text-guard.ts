/**
 * True when text read from a file looks like binary data (an image, a PDF, a zip, UTF-16) rather than text.
 * Binary files contain NUL or other control characters early on. A Latin-1 CSV read as UTF-8 only has
 * replacement characters, which are not counted, so it still opens (accents may look wrong).
 */
export function looksBinary(text: string): boolean {
  const sample = text.slice(0, 8192);
  if (sample.length === 0) return false;
  let controls = 0;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    if (c === 0) return true;
    if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) controls++;
  }
  return controls / sample.length > 0.01;
}

export const NOT_TEXT = 'That file does not look like text. Choose a UTF-8 text file instead.';
