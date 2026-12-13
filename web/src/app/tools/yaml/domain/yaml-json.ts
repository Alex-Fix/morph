import { parse, parseAllDocuments, stringify, YAMLParseError } from 'yaml';

export type YamlDirection = 'yaml-to-json' | 'json-to-yaml';

export class ConvertError extends Error {
  constructor(message: string, readonly line?: number) {
    super(message);
  }
}

export interface Converted { text: string; documents: number }

/** Parsing runs on the page and slows sharply past this size (about 0.5 s at 200 KB, 3 s at 500 KB). */
export const MAX_INPUT = 200_000;

function guard(source: string) {
  if (source.length > MAX_INPUT) throw new ConvertError('That is too large to convert here (over 200 KB of text).');
}

export function yamlToJson(source: string, indent = 2): Converted {
  guard(source);
  const docs = parseAllDocuments(source, { merge: true });
  for (const d of docs) {
    const e = d.errors[0];
    if (e) throw fromYaml(e);
  }
  let values: unknown[];
  try {
    values = docs.map((d) => d.toJS({ maxAliasCount: 100 })).filter((v, i) => !(docs.length > 1 && v === null && i === docs.length - 1));
  } catch (e) {
    throw new ConvertError(/alias/i.test((e as Error).message) ? 'Too many aliases: this looks like an alias bomb, so it was not expanded.' : `Could not convert: ${(e as Error).message}`);
  }
  const out = values.length === 1 ? values[0] : values;
  return { text: JSON.stringify(out ?? null, null, indent), documents: Math.max(values.length, 1) };
}

export function jsonToYaml(source: string): Converted {
  guard(source);
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (e) {
    throw new ConvertError(`Not valid JSON: ${(e as Error).message}`);
  }
  return { text: stringify(value, { indent: 2, lineWidth: 0 }), documents: 1 };
}

function fromYaml(e: YAMLParseError): ConvertError {
  const line = e.linePos?.[0].line;
  const msg = e.message.split('\n')[0];
  return new ConvertError(line ? `Line ${line}: ${msg}` : msg, line);
}

export { parse };
