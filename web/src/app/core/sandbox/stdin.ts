/** The lines the code reads from stdin (Python's input(), for example), from the text box: one per line, a final newline does not add an empty line, CR LF counts as one break. */
export function stdinLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Hands out the lines one by one; after the last one it returns null (end of input, so Python's input() raises EOFError). */
export class StdinFeeder {
  private readonly lines: string[];
  private pos = 0;
  constructor(text: string) {
    this.lines = stdinLines(text);
  }
  next(): string | null {
    return this.pos < this.lines.length ? this.lines[this.pos++] : null;
  }
}
