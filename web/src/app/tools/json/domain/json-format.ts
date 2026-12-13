import { ToolError } from '../../../core/tool-runner/tool-runner';

export type JsonMode = 'pretty' | 'minify';
export type JsonIndent = 2 | 4 | 'tab';

export interface JsonJob {
  text: string;
  mode: JsonMode;
  indent: JsonIndent;
}

export interface JsonResult {
  text: string;
  inputBytes: number;
  outputBytes: number;
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Line and column (1-based) of a character offset. */
export function lineColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, Math.min(offset, text.length)));
  const line = before.split('\n').length;
  return { line, column: before.length - (before.lastIndexOf('\n') + 1) + 1 };
}

/**
 * Plain wording for a parse failure, with where it happened. Browsers word the raw error differently and some
 * echo a piece of the input, so the original message is never shown or reported.
 */
export function describeJsonError(text: string, error: unknown): string {
  const raw = error instanceof Error ? error.message : '';
  // Anchored to the fixed parts of each browser's wording, because some messages quote part of the input.
  const pos = / in JSON at position (\d+)(?: \(line \d+ column \d+\))?$/.exec(raw);
  const lc = / at line (\d+) column (\d+) of the JSON data$/.exec(raw);
  if (/^(Unexpected end of JSON input|JSON Parse error: Unexpected EOF|(JSON\.parse: )?unexpected end of data\b.*)$/i.test(raw)) return 'The JSON ends too early. Check for a missing closing bracket, brace or quote.';
  if (pos) {
    const { line, column } = lineColumn(text, Number(pos[1]));
    return `This is not valid JSON. Check line ${line}, column ${column}.`;
  }
  if (lc) return `This is not valid JSON. Check line ${lc[1]}, column ${lc[2]}.`;
  return 'This is not valid JSON.';
}

export function formatJson(job: JsonJob): JsonResult {
  let value: unknown;
  if (job.text.trim() === '') throw new ToolError('Paste or choose some JSON to format it.', 'empty');
  try {
    value = JSON.parse(job.text);
  } catch (e) {
    throw new ToolError(describeJsonError(job.text, e), 'invalid_json');
  }
  const space = job.mode === 'minify' ? undefined : job.indent === 'tab' ? '\t' : job.indent;
  const text = JSON.stringify(value, null, space);
  return { text, inputBytes: bytes(job.text), outputBytes: bytes(text) };
}
