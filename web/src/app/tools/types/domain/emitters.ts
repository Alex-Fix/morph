import { camel, Names, pascal, singular, snake, T } from './infer';

export type Lang = 'ts' | 'csharp' | 'go' | 'python' | 'java' | 'kotlin' | 'rust' | 'jsonschema';

export interface LangInfo { id: Lang; label: string; ext: string }
export const LANGS: readonly LangInfo[] = [
  { id: 'ts', label: 'TypeScript', ext: 'ts' },
  { id: 'csharp', label: 'C#', ext: 'cs' },
  { id: 'go', label: 'Go', ext: 'go' },
  { id: 'python', label: 'Python', ext: 'py' },
  { id: 'java', label: 'Java', ext: 'java' },
  { id: 'kotlin', label: 'Kotlin', ext: 'kt' },
  { id: 'rust', label: 'Rust', ext: 'rs' },
  { id: 'jsonschema', label: 'JSON Schema', ext: 'json' },
];

export interface TypeOptions {
  lang: Lang;
  rootName: string;
  /** Look for dates, date-times and UUIDs in strings and use the language's own type when there is one. */
  detect: boolean;
  ts: { style: 'interface' | 'type'; readonly: boolean; exportKw: boolean; missing: 'optional' | 'nullable' };
  csharp: { record: boolean; lib: 'stj' | 'newtonsoft'; array: boolean; nullableRefs: boolean };
  go: { pointers: boolean };
  python: { style: 'dataclass' | 'typeddict' | 'pydantic' };
  java: { record: boolean };
}

export const DEFAULT_OPTIONS: TypeOptions = {
  lang: 'ts',
  rootName: 'Root',
  detect: false,
  ts: { style: 'interface', readonly: false, exportKw: true, missing: 'optional' },
  csharp: { record: false, lib: 'stj', array: false, nullableRefs: true },
  go: { pointers: true },
  python: { style: 'dataclass' },
  java: { record: true },
};

const isNull = (t: T) => t.k === 'p' && t.name === 'null';
/** A union of one type plus null: the type and "can be null". */
function splitNull(t: T): { t: T; nullable: boolean } {
  if (t.k === 'u') {
    const rest = t.items.filter((x) => !isNull(x));
    if (rest.length !== t.items.length) return { t: rest.length === 1 ? rest[0] : { k: 'u', items: rest }, nullable: true };
  }
  if (isNull(t)) return { t, nullable: true };
  return { t, nullable: false };
}

const set = (...w: string[]) => new Set(w);

interface Ctx {
  names: Names;
  decls: string[];
  imports: Set<string>;
}
const ctx = (reserved: ReadonlySet<string>): Ctx => ({ names: new Names(reserved), decls: [], imports: new Set() });
const ID = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const PYID = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Escapes a JSON key for a Kotlin string: `$` would start a template and `\f` has no escape there. */
const ktStr = (k: string) => JSON.stringify(k).replace(/\$/g, '\\$').replace(/\\f/g, '\\u000c');
/** Rust has no \uXXXX, \b or \f escapes. */
const rustStr = (k: string) => JSON.stringify(k).replace(/\\u([0-9a-fA-F]{4})/g, '\\u{$1}').replace(/\\b/g, '\\u{8}').replace(/\\f/g, '\\u{c}');
const join = (...parts: string[]) => parts.filter(Boolean).join('\n\n');
const key = (l: string) => l.replace(/;$/, '');
const sortedImports = (i: Set<string>) => [...i].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)).join('\n');
/** The declarations of a root type come out last; people read the root first. */
const body = (c: Ctx, dependenciesFirst = false) => (dependenciesFirst ? [...c.decls] : [...c.decls].reverse()).join('\n\n');

// ---------------- TypeScript ----------------
const TS_RESERVED = set('Object', 'String', 'Array', 'Date', 'Map', 'Set', 'Record', 'Promise', 'Number', 'Boolean', 'Error', 'Function', 'Symbol', 'Response', 'Request', 'Event', 'Node', 'Element', 'Partial', 'Readonly');

function emitTs(root: T, o: TypeOptions): string {
  const c = ctx(TS_RESERVED), x = o.ts;
  const ex = x.exportKw ? 'export ' : '';
  const ro = x.readonly ? 'readonly ' : '';
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p': return t.name === 'integer' ? 'number' : t.name === 'datetime' || t.name === 'date' || t.name === 'uuid' ? 'string' : t.name;
      case 'a': { const e = t.el ? ty(t.el, singular(hint)) : 'unknown'; return t.el?.k === 'u' ? `${x.readonly ? 'readonly ' : ''}(${e})[]` : `${x.readonly ? 'readonly ' : ''}${e}[]`; }
      case 'u': return t.items.map((i) => ty(i, hint)).join(' | ');
      case 'o': {
        const name = c.names.take(pascal(hint));
        const lines = [...t.fields].map(([k, f]) => {
          const key = ID.test(k) ? k : JSON.stringify(k);
          const opt = f.opt && x.missing === 'optional';
          let type = ty(f.t, k);
          if (f.opt && x.missing === 'nullable' && !type.split(' | ').includes('null')) type += ' | null';
          return `  ${ro}${key}${opt ? '?' : ''}: ${type};`;
        });
        c.decls.push(x.style === 'interface' ? `${ex}interface ${name} {\n${lines.join('\n')}\n}` : `${ex}type ${name} = {\n${lines.join('\n')}\n};`);
        return name;
      }
    }
  };
  const base = pascal(o.rootName);
  const top = ty(root, base);
  if (root.k !== 'o') c.decls.push(`${ex}type ${c.names.take(base)} = ${top};`);
  return body(c);
}

// ---------------- C# ----------------
const CS_RESERVED = set('List', 'Object', 'String', 'Task', 'Type', 'Array', 'Date', 'Map', 'Set', 'Record', 'Promise', 'Number', 'Boolean', 'Error', 'Function', 'Symbol', 'Response', 'Request', 'Event', 'Node', 'Element', 'Dictionary', 'Int64', 'Double', 'Int32', 'Int', 'DateTime', 'Guid', 'DateOnly');
const OBJECT_MEMBERS = set('Equals', 'GetType', 'ToString', 'GetHashCode', 'Finalize', 'MemberwiseClone', 'ReferenceEquals');

function emitCs(root: T, o: TypeOptions): string {
  const c = ctx(CS_RESERVED), x = o.csharp;
  const attr = (k: string) => (x.lib === 'stj' ? `[JsonPropertyName(${JSON.stringify(k)})]` : `[JsonProperty(${JSON.stringify(k)})]`);
  const refQ = x.nullableRefs ? '?' : '';
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p':
        if (t.name === 'datetime' || t.name === 'date' || t.name === 'uuid') c.imports.add('using System;');
        return { string: 'string', number: 'double', integer: 'long', boolean: 'bool', null: `object${refQ}`, unknown: `object${refQ}`, datetime: 'DateTime', date: 'DateOnly', uuid: 'Guid' }[t.name];
      case 'a': { const e = t.el ? ty(t.el, singular(hint)) : 'object'; if (x.array) return `${e}[]`; c.imports.add('using System.Collections.Generic;'); return `List<${e}>`; }
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        if (inner.k !== 'u' && nullable) { const s = ty(inner, hint); return s.endsWith('?') ? s : `${s}?`; }
        return `object${refQ}`;
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const taken = new Set<string>([name]);
        const members = [...t.fields].map(([k, f]) => {
          let type = ty(f.t, k);
          if (f.opt && !type.endsWith('?')) type = `${type}?`;
          if (!x.nullableRefs && type.endsWith('?') && /^(string|object)\?$/.test(type)) type = type.slice(0, -1);
          let prop = pascal(k);
          if (OBJECT_MEMBERS.has(prop)) prop += 'Value';
          const start = prop;
          for (let i = 2; taken.has(prop); i++) prop = start + i;
          taken.add(prop);
          return { k, type, prop };
        });
        if (x.record) {
          const ps = members.map((m) => `    ${attr(m.k).replace('[', '[property: ')} ${m.type} ${m.prop}`);
          c.decls.push(`public record ${name}(\n${ps.join(',\n')}\n);`);
        } else {
          const ps = members.map((m) => `${m.prop !== m.k || x.lib === 'newtonsoft' ? `  ${attr(m.k)}\n` : ''}  public ${m.type} ${m.prop} { get; set; }`);
          c.decls.push(`public class ${name}\n{\n${ps.join('\n')}\n}`);
        }
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName));
  c.imports.add(x.lib === 'stj' ? 'using System.Text.Json.Serialization;' : 'using Newtonsoft.Json;');
  if (root.k !== 'o') c.decls.push(`// Root value: ${top}`);
  return join(sortedImports(c.imports), body(c));
}

// ---------------- Go ----------------
function emitGo(root: T, o: TypeOptions): string {
  const c = ctx(set()), x = o.go;
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p':
        if (t.name === 'datetime') { c.imports.add('"time"'); return 'time.Time'; }
        return { string: 'string', number: 'float64', integer: 'int64', boolean: 'bool', null: 'any', unknown: 'any', uuid: 'string', date: 'string', datetime: '' }[t.name];
      case 'a': return `[]${t.el ? ty(t.el, singular(hint)) : 'any'}`;
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        if (inner.k !== 'u' && nullable) { const s = ty(inner, hint); return s === 'any' || s.startsWith('[]') ? s : `*${s}`; }
        return 'any';
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const taken = new Set<string>();
        const lines = [...t.fields].map(([k, f]) => {
          let type = ty(f.t, k);
          if (f.opt && x.pointers && !type.startsWith('*') && !type.startsWith('[]') && type !== 'any') type = `*${type}`;
          let fld = pascal(k);
          const start = fld;
          for (let i = 2; taken.has(fld); i++) fld = start + i;
          taken.add(fld);
          const plain = k !== '' && !/[\s",\\`]/.test(k);
          const tag = plain ? `\`json:"${k === '-' ? '-,' : k}${f.opt && k !== '-' ? ',omitempty' : ''}"\`` : `// JSON key ${JSON.stringify(k)} cannot be written in a struct tag; use a custom UnmarshalJSON`;
          return { fld, type, tag };
        });
        const w = Math.max(...lines.map((l) => l.fld.length), 0);
        const w2 = Math.max(...lines.map((l) => l.type.length), 0);
        c.decls.push(`type ${name} struct {\n${lines.map((l) => `\t${l.fld.padEnd(w)} ${l.type.padEnd(w2)} ${l.tag}`).join('\n')}\n}`);
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName));
  if (root.k !== 'o') c.decls.push(`// Root value: ${top}`);
  const imp = c.imports.size ? `import (\n${[...c.imports].map((i) => `\t${i}`).join('\n')}\n)` : '';
  return join('package model', imp, body(c));
}

// ---------------- Python ----------------
/** `from x import a` and `from x import b` become `from x import a, b`, sorted. */
function mergePyImports(lines: Set<string>): string {
  const mods = new Map<string, Set<string>>();
  for (const l of lines) {
    const m = /^from (\S+) import (.+)$/.exec(l);
    if (m) { const set = mods.get(m[1]) ?? new Set<string>(); m[2].split(',').forEach((n) => set.add(n.trim())); mods.set(m[1], set); }
  }
  return [...mods].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mod, names]) => `from ${mod} import ${[...names].sort().join(', ')}`).join('\n');
}

const PY_KEYWORDS = set('False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'match', 'case', 'type');

const PY_FIELD_RESERVED = set('date', 'datetime', 'list', 'str', 'int', 'float', 'bool', 'dict', 'UUID', 'Any', 'json', 'copy', 'schema', 'construct', 'validate');
/** True when `None` is one of the top-level alternatives (not nested inside brackets). */
function topNone(type: string): boolean {
  let depth = 0, cur = '';
  for (const ch of type + '|') {
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    if (ch === '|' && depth === 0) { if (cur.trim() === 'None') return true; cur = ''; } else cur += ch;
  }
  return false;
}

function emitPython(root: T, o: TypeOptions): string {
  const c = ctx(set('List', 'Dict', 'Any', 'Optional', 'Union', 'BaseModel', 'TypedDict', 'Field', 'UUID')), x = o.python;
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p':
        if (t.name === 'datetime') { c.imports.add('from datetime import datetime'); return 'datetime'; }
        if (t.name === 'date') { c.imports.add('from datetime import date'); return 'date'; }
        if (t.name === 'uuid') { c.imports.add('from uuid import UUID'); return 'UUID'; }
        if (t.name === 'null' || t.name === 'unknown') { c.imports.add('from typing import Any'); return 'Any'; }
        return { string: 'str', number: 'float', integer: 'int', boolean: 'bool' }[t.name]!;
      case 'a': return `list[${t.el ? ty(t.el, singular(hint)) : (c.imports.add('from typing import Any'), 'Any')}]`;
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        const parts = inner.k === 'u' ? inner.items.map((i) => ty(i, hint)) : [ty(inner, hint)];
        return [...parts, ...(nullable ? ['None'] : [])].join(' | ');
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const taken = new Set<string>();
        const fields = [...t.fields].map(([k, f]) => {
          let fld = snake(k);
          if (PY_KEYWORDS.has(fld) || PY_FIELD_RESERVED.has(fld) || fld.startsWith('model_')) fld += '_';
          const start = fld;
          for (let i = 2; taken.has(fld); i++) fld = start + i;
          taken.add(fld);
          const base = ty(f.t, k);
          const type = f.opt && !topNone(base) ? `${base} | None` : base;
          return { k, fld, type, base, opt: f.opt };
        });
        const idOnly = fields.every((f) => f.fld === f.k);
        if (x.style === 'typeddict') {
          c.imports.add('from typing import TypedDict');
          if (fields.every((f) => PYID.test(f.k) && !PY_KEYWORDS.has(f.k))) {
            const missing = fields.filter((f) => f.opt);
            if (missing.length) c.imports.add('from typing import NotRequired');
            c.decls.push(`class ${name}(TypedDict):\n${fields.length ? fields.map((f) => `    ${f.k}: ${f.opt ? `NotRequired[${f.base}]` : f.type}`).join('\n') : '    pass'}`);
          } else {
            if (fields.some((f) => f.opt)) c.imports.add('from typing import NotRequired');
            c.decls.push(`${name} = TypedDict(${JSON.stringify(name)}, {\n${fields.map((f) => `    ${JSON.stringify(f.k)}: ${f.opt ? `NotRequired[${f.base}]` : f.type},`).join('\n')}\n})`);
          }
        } else if (x.style === 'pydantic') {
          c.imports.add('from pydantic import BaseModel, ConfigDict, Field');
          const ordered = [...fields.filter((f) => !f.opt), ...fields.filter((f) => f.opt)];
          const lines = ordered.map((f) => {
            const alias = f.fld !== f.k ? `Field(${f.opt ? 'default=None, ' : ''}alias=${JSON.stringify(f.k)})` : f.opt ? 'None' : '';
            return `    ${f.fld}: ${f.type}${alias ? ` = ${alias}` : ''}`;
          });
          c.decls.push(`class ${name}(BaseModel):\n${idOnly ? '' : '    model_config = ConfigDict(populate_by_name=True)\n'}${lines.length ? lines.join('\n') : '    pass'}`);
        } else {
          c.imports.add('from dataclasses import dataclass');
          const ordered = [...fields.filter((f) => !f.opt), ...fields.filter((f) => f.opt)];
          const lines = ordered.map((f) => `    ${f.fld}: ${f.type}${f.opt ? ' = None' : ''}${f.fld !== f.k ? `  # JSON key: ${JSON.stringify(f.k)}` : ''}`);
          c.decls.push(`@dataclass\nclass ${name}:\n${lines.length ? lines.join('\n') : '    pass'}`);
        }
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName));
  if (root.k !== 'o') c.decls.push(`# Root value: ${top}`);
  return join(['from __future__ import annotations', mergePyImports(c.imports)].filter(Boolean).join('\n'), body(c, x.style === 'typeddict'));
}

// ---------------- Java ----------------
const JAVA_RESERVED = set('JsonProperty', 'List', 'Object', 'String', 'Map', 'Set', 'Record', 'Integer', 'Long', 'Double', 'Boolean', 'Instant', 'UUID', 'LocalDate', 'Class', 'Number', 'Void');
const JAVA_KEYWORDS = set('clone', 'finalize', 'getClass', 'hashCode', 'notify', 'notifyAll', 'toString', 'wait', 'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while', 'record', 'var', 'yield', 'null', 'true', 'false');

function emitJava(root: T, o: TypeOptions): string {
  const c = ctx(JAVA_RESERVED), x = o.java;
  c.imports.add('import com.fasterxml.jackson.annotation.JsonProperty;');
  let objects = 0; // only the first (root) type is public: a Java file may hold one public type
  const boxed: Record<string, string> = { long: 'Long', double: 'Double', boolean: 'Boolean' };
  const ty = (t: T, hint: string, box: boolean): string => {
    switch (t.k) {
      case 'p': {
        if (t.name === 'datetime') { c.imports.add('import java.time.Instant;'); return 'Instant'; }
        if (t.name === 'date') { c.imports.add('import java.time.LocalDate;'); return 'LocalDate'; }
        if (t.name === 'uuid') { c.imports.add('import java.util.UUID;'); return 'UUID'; }
        const p = { string: 'String', number: 'double', integer: 'long', boolean: 'boolean', null: 'Object', unknown: 'Object' }[t.name]!;
        return box ? (boxed[p] ?? p) : p;
      }
      case 'a': c.imports.add('import java.util.List;'); return `List<${t.el ? ty(t.el, singular(hint), true) : 'Object'}>`;
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        return inner.k !== 'u' && nullable ? ty(inner, hint, true) : 'Object';
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const pub = ++objects === 1 ? 'public ' : '';
        const taken = new Set<string>();
        const fields = [...t.fields].map(([k, f]) => {
          let fld = camel(k);
          if (JAVA_KEYWORDS.has(fld)) fld += 'Value';
          const start = fld;
          for (let i = 2; taken.has(fld); i++) fld = start + i;
          taken.add(fld);
          return { k, fld, type: ty(f.t, k, f.opt || (f.t.k === 'u' && splitNull(f.t).nullable)) };
        });
        if (x.record) {
          c.decls.push(`${pub}record ${name}(\n${fields.map((f) => `    @JsonProperty(${JSON.stringify(f.k)}) ${f.type} ${f.fld}`).join(',\n')}\n) {}`);
        } else {
          c.decls.push(`${pub}class ${name} {\n${fields.map((f) => `    @JsonProperty(${JSON.stringify(f.k)})\n    public ${f.type} ${f.fld};`).join('\n\n')}\n}`);
        }
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName), false);
  if (root.k !== 'o') c.decls.push(`// Root value: ${top}`);
  return join(sortedImports(c.imports), body(c));
}

// ---------------- Kotlin ----------------
const KT_RESERVED = set('List', 'String', 'Any', 'Int', 'Long', 'Double', 'Boolean', 'Map', 'Set', 'Unit', 'Nothing', 'Number', 'Array');
const KT_KEYWORDS = set('as', 'break', 'class', 'continue', 'do', 'else', 'false', 'for', 'fun', 'if', 'in', 'interface', 'is', 'null', 'object', 'package', 'return', 'super', 'this', 'throw', 'true', 'try', 'typealias', 'typeof', 'val', 'var', 'when', 'while');

function emitKotlin(root: T, o: TypeOptions): string {
  const c = ctx(KT_RESERVED);
  c.imports.add('import kotlinx.serialization.SerialName');
  c.imports.add('import kotlinx.serialization.Serializable');
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p': return { string: 'String', number: 'Double', integer: 'Long', boolean: 'Boolean', null: 'Any?', unknown: 'Any?', datetime: 'String', date: 'String', uuid: 'String' }[t.name];
      case 'a': return `List<${t.el ? ty(t.el, singular(hint)) : 'Any?'}>`;
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        if (inner.k !== 'u' && nullable) { const s = ty(inner, hint); return s.endsWith('?') ? s : `${s}?`; }
        return 'Any?';
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const taken = new Set<string>();
        const ps = [...t.fields].map(([k, f]) => {
          let fld = camel(k);
          if (KT_KEYWORDS.has(fld)) fld = `\`${fld}\``;
          const start = fld;
          for (let i = 2; taken.has(fld); i++) fld = start + i;
          taken.add(fld);
          let type = ty(f.t, k);
          if (f.opt && !type.endsWith('?')) type += '?';
          return `    @SerialName(${ktStr(k)}) val ${fld}: ${type}${f.opt ? ' = null' : ''}`;
        });
        c.decls.push(ps.length ? `@Serializable\ndata class ${name}(\n${ps.join(',\n')}\n)` : `@Serializable\nclass ${name}`);
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName));
  if (root.k !== 'o') c.decls.push(`// Root value: ${top}`);
  return join(sortedImports(c.imports), body(c));
}

// ---------------- Rust ----------------
const RUST_NO_RAW = set('self', 'Self', 'super', 'crate');
const RUST_KEYWORDS = set('try', 'final', 'abstract', 'become', 'box', 'do', 'macro', 'override', 'priv', 'typeof', 'unsized', 'virtual', 'yield', 'gen', 'as', 'break', 'const', 'continue', 'crate', 'else', 'enum', 'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while', 'async', 'await', 'dyn');

function emitRust(root: T, o: TypeOptions): string {
  const c = ctx(set('Vec', 'String', 'Option', 'Box', 'Result', 'Value', 'Self', 'Serialize', 'Deserialize', 'Some', 'None', 'Ok', 'Err', 'Debug', 'Clone'));
  const ty = (t: T, hint: string): string => {
    switch (t.k) {
      case 'p': return { string: 'String', number: 'f64', integer: 'i64', boolean: 'bool', null: 'serde_json::Value', unknown: 'serde_json::Value', datetime: 'String', date: 'String', uuid: 'String' }[t.name];
      case 'a': return `Vec<${t.el ? ty(t.el, singular(hint)) : 'serde_json::Value'}>`;
      case 'u': {
        const { t: inner, nullable } = splitNull(t);
        if (inner.k !== 'u' && nullable) return `Option<${ty(inner, hint)}>`;
        return 'serde_json::Value';
      }
      case 'o': {
        const name = c.names.take(pascal(hint));
        const taken = new Set<string>();
        const fs = [...t.fields].map(([k, f]) => {
          let fld = snake(k);
          if (RUST_NO_RAW.has(fld)) fld += '_';
          else if (RUST_KEYWORDS.has(fld)) fld = `r#${fld}`;
          const start = fld;
          for (let i = 2; taken.has(fld); i++) fld = `${start}${i}`;
          taken.add(fld);
          let type = ty(f.t, k);
          if (f.opt && !type.startsWith('Option<')) type = `Option<${type}>`;
          const attrs = [fld.replace(/^r#/, '') !== k ? `rename = ${rustStr(k)}` : '', f.opt ? 'default, skip_serializing_if = "Option::is_none"' : ''].filter(Boolean);
          return `${attrs.length ? `    #[serde(${attrs.join(', ')})]\n` : ''}    pub ${fld}: ${type},`;
        });
        c.decls.push(`#[derive(Debug, Clone, Serialize, Deserialize)]\npub struct ${name} {\n${fs.join('\n')}\n}`);
        return name;
      }
    }
  };
  const top = ty(root, pascal(o.rootName));
  if (root.k !== 'o') c.decls.push(`// Root value: ${top}`);
  return join('use serde::{Deserialize, Serialize};', body(c));
}

// ---------------- JSON Schema ----------------
function emitSchema(root: T, o: TypeOptions): string {
  const sch = (t: T): Record<string, unknown> => {
    switch (t.k) {
      case 'p': {
        if (t.name === 'datetime') return { type: 'string', format: 'date-time' };
        if (t.name === 'date') return { type: 'string', format: 'date' };
        if (t.name === 'uuid') return { type: 'string', format: 'uuid' };
        if (t.name === 'unknown') return {};
        return { type: t.name };
      }
      case 'a': return t.el ? { type: 'array', items: sch(t.el) } : { type: 'array' };
      case 'u': return { anyOf: t.items.map(sch) };
      case 'o': {
        const required = [...t.fields].filter(([, f]) => !f.opt).map(([k]) => k);
        const out: Record<string, unknown> = { type: 'object', properties: Object.fromEntries([...t.fields].map(([k, f]) => [k, sch(f.t)])) };
        if (required.length) out['required'] = required;
        return out;
      }
    }
  };
  return JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title: pascal(o.rootName), ...sch(root) }, null, 2);
}

export function emit(root: T, o: TypeOptions): string {
  switch (o.lang) {
    case 'ts': return emitTs(root, o);
    case 'csharp': return emitCs(root, o);
    case 'go': return emitGo(root, o);
    case 'python': return emitPython(root, o);
    case 'java': return emitJava(root, o);
    case 'kotlin': return emitKotlin(root, o);
    case 'rust': return emitRust(root, o);
    case 'jsonschema': return emitSchema(root, o);
  }
}
