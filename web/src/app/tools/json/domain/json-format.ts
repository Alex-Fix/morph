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

export function formatJson(job: JsonJob): JsonResult {
  let value: unknown;
  try {
    value = JSON.parse(job.text);
  } catch (e) {
    throw new ToolError(e instanceof Error ? e.message : 'Invalid JSON', 'invalid_json');
  }
  const space = job.mode === 'minify' ? undefined : job.indent === 'tab' ? '\t' : job.indent;
  const text = JSON.stringify(value, null, space);
  return { text, inputBytes: bytes(job.text), outputBytes: bytes(text) };
}
