export class TypesError extends Error {}

export const MAX_INPUT = 500_000;
export const MAX_DEPTH = 40;
export const MAX_FIELDS = 2000;

export type Prim = 'string' | 'number' | 'integer' | 'boolean' | 'null' | 'unknown' | 'datetime' | 'date' | 'uuid';
export type T =
  | { k: 'p'; name: Prim }
  | { k: 'o'; fields: Map<string, { t: T; opt: boolean }> }
  | { k: 'a'; el: T | null }
  | { k: 'u'; items: T[] };

// RFC 3339 with a zone, which every target language parses; other date-times stay plain strings.
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const STRINGISH = new Set<Prim>(['string', 'datetime', 'date', 'uuid']);

export function stringKind(s: string, detect: boolean): Prim {
  if (!detect) return 'string';
  if (UUID.test(s)) return 'uuid';
  if (DATETIME.test(s)) return 'datetime';
  if (DATE.test(s)) return 'date';
  return 'string';
}

export function infer(v: unknown, detect: boolean, depth = 0): T {
  if (depth > MAX_DEPTH) throw new TypesError('This JSON is nested too deeply.');
  if (v === null) return { k: 'p', name: 'null' };
  if (typeof v === 'string') return { k: 'p', name: stringKind(v, detect) };
  if (typeof v === 'boolean') return { k: 'p', name: 'boolean' };
  if (typeof v === 'number') return { k: 'p', name: Number.isInteger(v) ? 'integer' : 'number' };
  if (Array.isArray(v)) return { k: 'a', el: v.map((x) => infer(x, detect, depth + 1)).reduce<T | null>((a, b) => (a ? merge(a, b) : b), null) };
  if (typeof v === 'object') {
    const fields = new Map<string, { t: T; opt: boolean }>();
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length > MAX_FIELDS) throw new TypesError(`An object has more than ${MAX_FIELDS} fields. This looks like a map, not a record type.`);
    for (const [k, x] of entries) fields.set(k, { t: infer(x, detect, depth + 1), opt: false });
    return { k: 'o', fields };
  }
  return { k: 'p', name: 'unknown' };
}

export function merge(a: T, b: T): T {
  if (a.k === 'p' && b.k === 'p') {
    if (a.name === b.name) return a;
    if ((a.name === 'integer' && b.name === 'number') || (a.name === 'number' && b.name === 'integer')) return { k: 'p', name: 'number' };
    // A field that is sometimes a date and sometimes other text is just text.
    if (STRINGISH.has(a.name) && STRINGISH.has(b.name)) return { k: 'p', name: 'string' };
  }
  if (a.k === 'o' && b.k === 'o') {
    // Updates `a` in place: it is always a fresh accumulator, and copying it for every element is quadratic.
    for (const [k, f] of a.fields) {
      const g = b.fields.get(k);
      if (g) { f.t = merge(f.t, g.t); f.opt = f.opt || g.opt; } else f.opt = true;
    }
    for (const [k, g] of b.fields) if (!a.fields.has(k)) a.fields.set(k, { t: g.t, opt: true });
    if (a.fields.size > MAX_FIELDS) throw new TypesError(`The samples together have more than ${MAX_FIELDS} different fields in one object.`);
    return a;
  }
  if (a.k === 'a' && b.k === 'a') return { k: 'a', el: a.el && b.el ? merge(a.el, b.el) : (a.el ?? b.el) };
  const items: T[] = [];
  const isNum = (n: string) => n === 'integer' || n === 'number';
  const add = (t: T) => {
    if (t.k === 'u') return t.items.forEach(add);
    const i = items.findIndex((x) => {
      if (x.k !== t.k) return false;
      if (t.k !== 'p') return true;
      const xn = (x as typeof t).name;
      return xn === t.name || (isNum(xn) && isNum(t.name)) || (STRINGISH.has(xn) && STRINGISH.has(t.name));
    });
    if (i < 0) items.push(t);
    else items[i] = merge(items[i], t);
  };
  add(a);
  add(b);
  return items.length === 1 ? items[0] : { k: 'u', items };
}

/**
 * Reads the sample text. One JSON document is normal; several documents, one per line (JSON Lines),
 * are merged as separate samples so fields missing from some of them become optional.
 */
export function parseSamples(source: string): unknown[] {
  try {
    return [JSON.parse(source)];
  } catch (first) {
    const lines = source.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length > 1) {
      try {
        return lines.map((l) => JSON.parse(l) as unknown);
      } catch { /* not JSON Lines either: report the first error below */ }
    }
    throw new TypesError(first instanceof Error ? first.message : 'This is not valid JSON.');
  }
}

export function inferSamples(samples: unknown[], detect: boolean): T {
  return samples.map((s) => infer(s, detect)).reduce((a, b) => merge(a, b));
}

// ---- names ----

const words = (s: string): string[] => s.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+/g) ?? [];
const cap = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase();

export const pascal = (s: string): string => {
  const w = s.match(/[A-Za-z0-9]+/g) ?? [];
  const p = w.map((x) => x[0].toUpperCase() + x.slice(1)).join('');
  return /^[0-9]/.test(p) || p === '' ? `T${p}` : p;
};
export const camel = (s: string): string => {
  const w = words(s);
  const c = w.map((x, i) => (i === 0 ? x.toLowerCase() : cap(x))).join('');
  return /^[0-9]/.test(c) || c === '' ? `f${c}` : c;
};
export const snake = (s: string): string => {
  const c = words(s).map((x) => x.toLowerCase()).join('_');
  return /^[0-9]/.test(c) || c === '' ? `f_${c}` : c;
};
export const singular = (s: string): string => {
  const one = /ies$/i.test(s) ? s.replace(/ies$/i, 'y') : /(ss|us)$/i.test(s) ? s : s.replace(/s$/i, '');
  return one === s ? `${s} item` : one; // "list" -> "ListItem", never the same name as the array
};

/** Hands out names that are valid and not used yet; a clash adds a number, a reserved word adds a suffix. */
export class Names {
  private used = new Set<string>();
  constructor(private readonly reserved: ReadonlySet<string> = new Set()) {}
  take(base: string, suffix = 'Model'): string {
    let n = base;
    if (this.reserved.has(n)) n += suffix;
    const start = n;
    for (let i = 2; this.used.has(n); i++) n = start + i;
    this.used.add(n);
    return n;
  }
}
