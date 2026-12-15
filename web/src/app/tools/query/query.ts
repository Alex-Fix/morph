import { exec } from 'jsonpath-rfc9535';

export class QueryError extends Error {}

export const MAX_INPUT = 2_000_000;
/** Matches shown at most; the count still says how many there were. */
export const MAX_RESULTS = 1000;
/** Output text is cut here, so a query that prints a huge result cannot freeze the page. */
export const MAX_OUTPUT = 1_000_000;

export interface JsonPathResult { values: unknown[]; paths: string[]; total: number }

export function parseInput(text: string): unknown {
  if (text.length > MAX_INPUT) throw new QueryError('That is too large for this page (over 2 MB of text).');
  if (text.trim() === '') throw new QueryError('Paste some JSON to query.');
  try {
    return JSON.parse(text) as unknown;
  } catch (e) {
    throw new QueryError(`Not valid JSON: ${(e as Error).message}`);
  }
}

/** The standard way to write where a value was found: $['store']['book'][0]. The library already escapes the keys. */
function normalized(path: readonly (string | number)[]): string {
  return '$' + path.map((k) => (typeof k === 'number' ? `[${k}]` : `['${k}']`)).join('');
}

/** Runs a JSONPath query (RFC 9535) and returns the matched values and where they were found. */
export function runJsonPath(doc: unknown, path: string): JsonPathResult {
  const q = path.trim();
  if (q === '') throw new QueryError('Type a JSONPath query, for example $.store.book[*].title');
  const values: unknown[] = [];
  const paths: string[] = [];
  let total = 0;
  try {
    exec(doc as never, q, (value, p) => {
      total++;
      if (values.length < MAX_RESULTS) { values.push(value); paths.push(normalized(p)); }
    });
  } catch (e) {
    throw new QueryError(`Not a valid JSONPath: ${(e as Error).message.split('\n')[0]}`);
  }
  return { values, paths, total };
}

export interface JqJob {
  /** The JSON text to query. */
  input: string;
  query: string;
  compact: boolean;
  raw: boolean;
  sortKeys: boolean;
  slurp: boolean;
}

export interface JqResult { text: string; truncated: boolean; warnings: string }

/** The part of the jq engine this tool uses, so tests can run the same code with a node-loaded engine. */
export interface JqEngine {
  raw(input: string, query: string, flags?: string[]): { stdout: string; stderr: string; exitCode: number };
}

export function jqFlags(j: Pick<JqJob, 'compact' | 'raw' | 'sortKeys' | 'slurp'>): string[] {
  const f: string[] = [];
  if (j.compact) f.push('-c');
  if (j.raw) f.push('-r');
  if (j.sortKeys) f.push('-S');
  if (j.slurp) f.push('-s');
  return f;
}

export function runJq(engine: JqEngine, job: JqJob): JqResult {
  if (job.input.length > MAX_INPUT) throw new QueryError('That is too large for this page (over 2 MB of text).');
  if (job.input.trim() === '') throw new QueryError('Paste some JSON to query.');
  if (job.query.trim() === '') throw new QueryError('Type a jq program, for example .store.book[].title');
  const r = engine.raw(job.input, job.query, jqFlags(job));
  if (r.exitCode !== 0) throw new QueryError(r.stderr.trim() || 'jq could not run this program.');
  const truncated = r.stdout.length > MAX_OUTPUT;
  return { text: (truncated ? r.stdout.slice(0, MAX_OUTPUT) : r.stdout).replace(/\n$/, ''), truncated, warnings: r.stderr.trim() };
}

export const SAMPLE = `{
  "store": {
    "book": [
      { "category": "reference", "author": "Nigel Rees", "title": "Sayings of the Century", "price": 8.95 },
      { "category": "fiction", "author": "Evelyn Waugh", "title": "Sword of Honour", "price": 12.99 },
      { "category": "fiction", "author": "Herman Melville", "title": "Moby Dick", "isbn": "0-553-21311-3", "price": 8.99 },
      { "category": "fiction", "author": "J. R. R. Tolkien", "title": "The Lord of the Rings", "isbn": "0-395-19395-8", "price": 22.99 }
    ],
    "bicycle": { "color": "red", "price": 399 }
  }
}`;

export interface Example { label: string; query: string }

export const JSONPATH_EXAMPLES: readonly Example[] = [
  { label: 'All authors', query: '$.store.book[*].author' },
  { label: 'Every price, at any depth', query: '$..price' },
  { label: 'Titles of books under 10', query: '$.store.book[?@.price < 10].title' },
  { label: 'The last book', query: '$.store.book[-1]' },
  { label: 'The first two books', query: '$.store.book[0:2]' },
  { label: 'Books that have an ISBN', query: '$.store.book[?@.isbn].title' },
];

export const JQ_EXAMPLES: readonly Example[] = [
  { label: 'All titles', query: '.store.book[].title' },
  { label: 'Total price of the books', query: '[.store.book[].price] | add' },
  { label: 'Titles and prices only', query: '.store.book[] | {title, price}' },
  { label: 'Books under 10, counted', query: '.store.book | map(select(.price < 10)) | length' },
  { label: 'Count of books per category', query: '.store.book | group_by(.category) | map({category: .[0].category, count: length})' },
  { label: 'The keys of the store', query: '.store | keys' },
];
