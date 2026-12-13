import { parse, parseAllDocuments, stringify, YAMLParseError } from 'yaml';

export type YamlDirection = 'yaml-to-json' | 'json-to-yaml';

export class ConvertError extends Error {
  constructor(message: string, readonly line?: number) {
    super(message);
  }
}

export interface Converted { text: string; documents: number }

export function yamlToJson(source: string, indent = 2): Converted {
  const docs = parseAllDocuments(source);
  for (const d of docs) {
    const e = d.errors[0];
    if (e) throw fromYaml(e);
  }
  const values = docs.map((d) => d.toJS({ maxAliasCount: 100 })).filter((v, i) => !(docs.length > 1 && v === null && i === docs.length - 1));
  const out = values.length === 1 ? values[0] : values;
  return { text: JSON.stringify(out ?? null, null, indent), documents: Math.max(values.length, 1) };
}

export function jsonToYaml(source: string): Converted {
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
