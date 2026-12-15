import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { parseAllDocuments, stringify as stringifyYaml } from 'yaml';
import { cleanHeaders } from '../docs/csv-json';
import { parseCsv } from '../csv/csv-parse';

export type DataFormat = 'json' | 'yaml' | 'toml' | 'xml' | 'csv';
export const FORMATS: readonly DataFormat[] = ['json', 'yaml', 'toml', 'xml', 'csv'];
export const FORMAT_LABEL: Readonly<Record<DataFormat, string>> = { json: 'JSON', yaml: 'YAML', toml: 'TOML', xml: 'XML', csv: 'CSV' };
export const FILE_EXT: Readonly<Record<DataFormat, string>> = { json: 'json', yaml: 'yaml', toml: 'toml', xml: 'xml', csv: 'csv' };

export class DataError extends Error {}

export interface DataOptions {
  /** Spaces per level, or 0 for a tab. JSON, YAML, TOML and XML output. */
  indent: 2 | 4 | 0;
  /** Turn "42", "true" and "null" into numbers, booleans and null when reading CSV and XML. */
  types: boolean;
  /** CSV: the first row holds the column names. */
  header: boolean;
  /** CSV output delimiter. */
  delimiter: ',' | ';' | '\t' | '|';
  /** XML output: the name of the outer element when the data has no single outer key. */
  root: string;
  /** XML: read attributes (as "@_name" keys) and write keys that start with "@_" as attributes. */
  attributes: boolean;
}

export const DEFAULT_OPTIONS: DataOptions = { indent: 2, types: true, header: true, delimiter: ',', root: 'root', attributes: true };

/** Parsing runs on the page; past this size it gets slow. */
export const MAX_INPUT = 500_000;

function guard(text: string) {
  if (text.length > MAX_INPUT) throw new DataError('That is too large to convert here (over 500 KB of text).');
  if (text.trim() === '') throw new DataError('Paste or type something to convert.');
}

function typed(v: string): unknown {
  if (v === '') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v)) {
    const n = Number(v);
    // Long digit strings (ids, phone numbers) stay text so no digits are lost.
    if (Number.isFinite(n) && String(n) === v.replace(/^-0$/, '0')) return n;
  }
  return v;
}

const XML_NAME = /^[A-Za-z_][\w.-]*$/;

function indentUnit(o: DataOptions): string | number {
  return o.indent === 0 ? '\t' : o.indent;
}

function parseXml(text: string, o: DataOptions): unknown {
  const bad = XMLValidator.validate(text);
  if (bad !== true) throw new DataError(`Not valid XML: ${bad.err.msg} (line ${bad.err.line}).`);
  const p = new XMLParser({ ignoreAttributes: !o.attributes, attributeNamePrefix: '@_', parseTagValue: o.types, parseAttributeValue: o.types, trimValues: true, processEntities: true, ignoreDeclaration: true, ignorePiTags: true, numberParseOptions: { leadingZeros: false, hex: false, eNotation: false } });
  try {
    return p.parse(text) as unknown;
  } catch (e) {
    throw new DataError(`Not valid XML: ${(e as Error).message}`);
  }
}

function parseCsvValue(text: string, o: DataOptions): unknown {
  let parsed;
  try {
    parsed = parseCsv({ text });
  } catch (e) {
    throw new DataError(e instanceof Error ? e.message : 'This is not valid CSV.');
  }
  const conv = (v: string) => (o.types ? typed(v) : v);
  if (!o.header) return [parsed.headers, ...parsed.rows].map((r) => r.map(conv));
  const headers = cleanHeaders(parsed.headers);
  return parsed.rows.map((r) => {
    const rec: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    headers.forEach((h, i) => { rec[h] = conv(r[i] ?? ''); });
    return rec;
  });
}

/** Reads text in the given format into plain data. */
export function parseData(format: DataFormat, text: string, o: DataOptions = DEFAULT_OPTIONS): unknown {
  guard(text);
  switch (format) {
    case 'json':
      try { return JSON.parse(text) as unknown; } catch (e) { throw new DataError(`Not valid JSON: ${(e as Error).message}`); }
    case 'yaml': {
      const docs = parseAllDocuments(text, { merge: true });
      for (const d of docs) if (d.errors[0]) throw new DataError(`Not valid YAML: ${d.errors[0].message.split('\n')[0]}`);
      try {
        const values = docs.map((d) => d.toJS({ maxAliasCount: 100 }) as unknown).filter((v, i) => !(docs.length > 1 && v === null && i === docs.length - 1));
        return values.length === 1 ? values[0] : values;
      } catch (e) {
        throw new DataError(/excessive alias|resource exhaustion/i.test((e as Error).message) ? 'Too many aliases: this looks like an alias bomb, so it was not expanded.' : `Could not convert: ${(e as Error).message}`);
      }
    }
    case 'toml':
      try { return parseToml(text); } catch (e) { throw new DataError(`Not valid TOML: ${(e as Error).message.split('\n')[0]}`); }
    case 'xml':
      return parseXml(text, o);
    case 'csv':
      return parseCsvValue(text, o);
  }
}

function isPlain(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function csvCell(v: unknown, d: string): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.includes(d) || /["\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(value: unknown, o: DataOptions): string {
  const list: unknown[] = Array.isArray(value) ? (plain(value) as unknown[]) : [plain(value)];
  if (list.length === 0) return '';
  const d = o.delimiter;
  if (list.every((x) => Array.isArray(x))) return (list as unknown[][]).map((r) => r.map((c) => csvCell(c, d)).join(d)).join('\n');
  if (!list.every(isPlain)) throw new DataError('CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.');
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const rec of list as Record<string, unknown>[]) for (const k of Object.keys(rec)) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  const lines = o.header ? [keys.map((k) => csvCell(k, d)).join(d)] : [];
  for (const rec of list as Record<string, unknown>[]) lines.push(keys.map((k) => csvCell(Object.hasOwn(rec, k) ? rec[k] : undefined, d)).join(d));
  return lines.join('\n');
}

/** TOML has no null: empty values in tables are left out; in lists they would shift the positions, so they are refused. */
function dropNulls(v: unknown): unknown {
  if (Array.isArray(v)) {
    if (v.some((x) => x === null || x === undefined)) throw new DataError('TOML cannot hold an empty value inside a list.');
    return v.map(dropNulls);
  }
  if (isPlain(v) && !(v instanceof Date)) {
    const out = Object.create(null) as Record<string, unknown>;
    for (const [k, x] of Object.entries(v)) if (x !== null && x !== undefined) Object.defineProperty(out, k, { value: dropNulls(x), enumerable: true, writable: true, configurable: true });
    return out;
  }
  return v;
}

/** Dates (from TOML or YAML) become ISO text, so XML and CSV never see a Date object. Other odd values become plain data. */
function plain(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (isPlain(v)) {
    const out = Object.create(null) as Record<string, unknown>;
    for (const [k, x] of Object.entries(v)) Object.defineProperty(out, k, { value: plain(x), enumerable: true, writable: true, configurable: true });
    return out;
  }
  return v;
}

const NAME_RULE = 'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.';

/** Every key becomes an element or attribute name, so each has to be a valid one. */
function checkXmlNames(v: unknown, o: DataOptions): void {
  if (Array.isArray(v)) { v.forEach((x) => checkXmlNames(x, o)); return; }
  if (!isPlain(v)) return;
  for (const [k, x] of Object.entries(v)) {
    if (k === '#text') { if (isPlain(x) || Array.isArray(x)) throw new DataError(NAME_RULE); continue; }
    if (o.attributes && k.startsWith('@_')) {
      if (!XML_NAME.test(k.slice(2)) || (x !== null && typeof x === 'object')) throw new DataError(NAME_RULE);
      continue;
    }
    if (!XML_NAME.test(k)) throw new DataError(NAME_RULE);
    checkXmlNames(x, o);
  }
}

/** Writes plain data in the given format. */
export function stringifyData(format: DataFormat, value: unknown, o: DataOptions = DEFAULT_OPTIONS): string {
  switch (format) {
    case 'json':
      return JSON.stringify(value ?? null, null, o.indent === 0 ? '\t' : o.indent);
    case 'yaml':
      return stringifyYaml(value ?? null, { indent: o.indent === 0 ? 2 : o.indent, lineWidth: 0 }).trimEnd();
    case 'toml':
      if (!isPlain(value)) throw new DataError('TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.');
      try { return stringifyToml(dropNulls(value) as Record<string, unknown>).trimEnd(); } catch (e) { throw new DataError(`Could not write TOML: ${(e as Error).message}`); }
    case 'xml': {
      value = plain(value);
      const root = o.root.trim();
      if (!XML_NAME.test(root)) throw new DataError('The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.');
      const keys = isPlain(value) ? Object.keys(value) : [];
      const single = keys.length === 1 && XML_NAME.test(keys[0]) && !keys[0].startsWith('@_') && !Array.isArray((value as Record<string, unknown>)[keys[0]]);
      const doc = single ? value : { [root]: Array.isArray(value) ? { item: value } : value ?? '' };
      checkXmlNames(doc, o);
      try {
        const b = new XMLBuilder({ ignoreAttributes: !o.attributes, attributeNamePrefix: '@_', format: true, indentBy: o.indent === 0 ? '\t' : ' '.repeat(o.indent), suppressEmptyNode: true });
        return String(b.build(doc)).trimEnd();
      } catch (e) {
        throw new DataError(`Could not write XML: ${(e as Error).message}`);
      }
    }
    case 'csv':
      return toCsv(value, o);
  }
}

export function convertData(from: DataFormat, to: DataFormat, text: string, o: DataOptions = DEFAULT_OPTIONS): string {
  return stringifyData(to, parseData(from, text, o), o);
}

/** A best guess at the format of pasted text, or null when nothing fits. */
export function detectFormat(text: string): DataFormat | null {
  if (text.length > MAX_INPUT) return null;
  const t = text.trim();
  if (!t) return null;
  if (/^[[{]/.test(t)) { try { JSON.parse(t); return 'json'; } catch { /* maybe TOML table header */ } }
  if (/^<[?!A-Za-z]/.test(t)) return 'xml';
  if (/^\[[\w.-]+\]\s*$/m.test(t) || /^[\w.-]+\s*=\s*\S/m.test(t)) return 'toml';
  if (/^---\s*$/m.test(t) || /^[\w"'-][^\n:]*:(\s|$)/m.test(t) || /^[ \t]*-[ \t]+\S/m.test(t)) return 'yaml';
  const first = t.split(/\r?\n/)[0];
  if (/[,;\t|]/.test(first)) return 'csv';
  try { JSON.parse(t); return 'json'; } catch { return null; }
}
