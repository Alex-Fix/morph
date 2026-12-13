export class TypesError extends Error {}

export type Lang = 'ts' | 'csharp';
export const MAX_INPUT = 500_000;
const MAX_DEPTH = 40;

type T =
  | { k: 'p'; name: 'string' | 'number' | 'integer' | 'boolean' | 'null' | 'unknown' }
  | { k: 'o'; fields: Map<string, { t: T; opt: boolean }> }
  | { k: 'a'; el: T | null }
  | { k: 'u'; items: T[] };

function infer(v: unknown, depth = 0): T {
  if (depth > MAX_DEPTH) throw new TypesError('This JSON is nested too deeply.');
  if (v === null) return { k: 'p', name: 'null' };
  if (typeof v === 'string') return { k: 'p', name: 'string' };
  if (typeof v === 'boolean') return { k: 'p', name: 'boolean' };
  if (typeof v === 'number') return { k: 'p', name: Number.isInteger(v) ? 'integer' : 'number' };
  if (Array.isArray(v)) return { k: 'a', el: v.map((x) => infer(x, depth + 1)).reduce<T | null>((a, b) => (a ? merge(a, b) : b), null) };
  if (typeof v === 'object') {
    const fields = new Map<string, { t: T; opt: boolean }>();
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) fields.set(k, { t: infer(x, depth + 1), opt: false });
    return { k: 'o', fields };
  }
  return { k: 'p', name: 'unknown' };
}

function merge(a: T, b: T): T {
  if (a.k === 'p' && b.k === 'p') {
    if (a.name === b.name) return a;
    if ((a.name === 'integer' && b.name === 'number') || (a.name === 'number' && b.name === 'integer')) return { k: 'p', name: 'number' };
  }
  if (a.k === 'o' && b.k === 'o') {
    const fields = new Map<string, { t: T; opt: boolean }>();
    for (const [k, f] of a.fields) {
      const g = b.fields.get(k);
      fields.set(k, g ? { t: merge(f.t, g.t), opt: f.opt || g.opt } : { t: f.t, opt: true });
    }
    for (const [k, g] of b.fields) if (!a.fields.has(k)) fields.set(k, { t: g.t, opt: true });
    return { k: 'o', fields };
  }
  if (a.k === 'a' && b.k === 'a') return { k: 'a', el: a.el && b.el ? merge(a.el, b.el) : (a.el ?? b.el) };
  const items: T[] = [];
  const add = (t: T) => {
    if (t.k === 'u') return t.items.forEach(add);
    const isNum = (n: string) => n === 'integer' || n === 'number';
    const i = items.findIndex((x) => x.k === t.k && (t.k !== 'p' || (x as typeof t).name === t.name || (isNum((x as typeof t).name) && isNum(t.name))));
    if (i < 0) items.push(t);
    else items[i] = merge(items[i], t);
  };
  add(a);
  add(b);
  return items.length === 1 ? items[0] : { k: 'u', items };
}

const pascal = (s: string) => {
  const w = s.match(/[A-Za-z0-9]+/g) ?? [];
  const p = w.map((x) => x[0].toUpperCase() + x.slice(1)).join('');
  return /^[0-9]/.test(p) || p === '' ? `T${p}` : p;
};
const singular = (s: string) => {
  const one = /ies$/i.test(s) ? s.replace(/ies$/i, 'y') : /(ss|us)$/i.test(s) ? s : s.replace(/s$/i, '');
  return one === s ? `${s} item` : one; // "list" -> "ListItem", never the same name as the array
};
const TYPE_NAMES = new Set(['List', 'Object', 'String', 'Task', 'Type', 'Array', 'Date', 'Map', 'Set', 'Record', 'Promise', 'Number', 'Boolean', 'Error', 'Function', 'Symbol', 'Response', 'Request', 'Event', 'Node', 'Element', 'Dictionary', 'Int64', 'Double', 'Int32', 'Int']);
const OBJECT_MEMBERS = new Set(['Equals', 'GetType', 'ToString', 'GetHashCode', 'Finalize', 'MemberwiseClone', 'ReferenceEquals']);
const ID = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function jsonToTypes(source: string, lang: Lang, rootName = 'Root'): string {
  if (source.length > MAX_INPUT) throw new TypesError(`Input is too large (limit ${MAX_INPUT.toLocaleString('en')} characters).`);
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch (e) {
    throw new TypesError(e instanceof Error ? e.message : 'This is not valid JSON.');
  }
  const root = infer(value);
  const decls: string[] = [];
  const used = new Set<string>();
  const unique = (base: string) => {
    let n = pascal(base), i = 2;
    if (TYPE_NAMES.has(n)) n += 'Model';
    const start = n;
    while (used.has(n)) n = start + i++;
    used.add(n);
    return n;
  };

  const ts = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p': return t.name === 'integer' ? 'number' : t.name;
      case 'a': return t.el ? (t.el.k === 'u' ? `(${ts(t.el, singular(hint))})[]` : `${ts(t.el, singular(hint))}[]`) : 'unknown[]';
      case 'u': return t.items.map((x) => ts(x, hint)).join(' | ');
      case 'o': {
        const name = unique(hint);
        const lines = [...t.fields].map(([k, f]) => `  ${ID.test(k) ? k : JSON.stringify(k)}${f.opt ? '?' : ''}: ${ts(f.t, k)};`);
        decls.push(`export interface ${name} {\n${lines.join('\n')}\n}`);
        return name;
      }
    }
  };

  const cs = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p': return { string: 'string', number: 'double', integer: 'long', boolean: 'bool', null: 'object?', unknown: 'object?' }[t.name];
      case 'a': return `List<${t.el ? cs(t.el, singular(hint)) : 'object'}>`;
      case 'u': {
        const nonNull = t.items.filter((x) => !(x.k === 'p' && x.name === 'null'));
        if (nonNull.length === 1) { const s = cs(nonNull[0], hint); return s.endsWith('?') ? s : `${s}?`; }
        return 'object';
      }
      case 'o': {
        const name = unique(hint);
        const taken = new Set<string>([name]);
        const props = [...t.fields].map(([k, f]) => {
          let type = cs(f.t, k);
          if (f.opt && !type.endsWith('?')) type = `${type}?`;
          // Property names must differ from each other, the class name and System.Object members.
          let prop = pascal(k);
          if (OBJECT_MEMBERS.has(prop)) prop += 'Value';
          const start = prop;
          for (let i = 2; taken.has(prop); i++) prop = start + i;
          taken.add(prop);
          const attr = prop !== k ? `  [JsonPropertyName(${JSON.stringify(k)})]\n` : '';
          return `${attr}  public ${type} ${prop} { get; set; }`;
        });
        decls.push(`public class ${name}\n{\n${props.join('\n')}\n}`);
        return name;
      }
    }
  };

  const base = /[A-Za-z0-9]/.test(rootName) ? pascal(rootName) : 'Root';
  if (lang === 'ts') {
    const top = ts(root, base);
    if (root.k !== 'o') decls.push(`export type ${unique(base)} = ${top};`);
  } else {
    const top = cs(root, base);
    if (root.k !== 'o') decls.push(`// Root value: ${top}`);
  }
  const header = lang === 'csharp' ? 'using System.Collections.Generic;\nusing System.Text.Json.Serialization;\n\n' : '';
  // The root declaration is pushed last; show it first.
  return header + [...decls].reverse().join('\n\n');
}
