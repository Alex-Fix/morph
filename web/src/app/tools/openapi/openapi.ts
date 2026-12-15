import { parseDocument } from 'yaml';

/** Reads an OpenAPI 3.x or Swagger 2.0 document and turns it into plain lists for a page. Pure code; nothing is fetched. */

export class OpenApiError extends Error {}

export const MAX_JSON = 5_000_000;
export const MAX_YAML = 5_000_000;
export const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
export type Method = (typeof METHODS)[number];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');

export interface Param { name: string; in: string; required: boolean; type: string; description: string }
export interface SchemaNode {
  name: string;
  type: string;
  required: boolean;
  description: string;
  /** Allowed values, format or other short notes. */
  notes: string[];
  children: SchemaNode[];
  /** True where a loop (or the depth limit) stopped the tree. */
  more: boolean;
}
export interface Body { contentType: string; schema: SchemaNode | null; example: string }
export interface Response { status: string; description: string; bodies: Body[] }
export interface Operation {
  id: string;
  method: Method;
  path: string;
  summary: string;
  description: string;
  tags: string[];
  deprecated: boolean;
  params: Param[];
  requestBody: { required: boolean; bodies: Body[] } | null;
  responses: Response[];
  security: string[];
  curl: string;
}
export interface Summary {
  version: string;
  title: string;
  apiVersion: string;
  description: string;
  servers: { url: string; description: string }[];
  tags: { name: string; description: string }[];
  operations: Operation[];
  schemas: { name: string; node: SchemaNode }[];
}

export function parseSpec(text: string): unknown {
  const t = text.trim();
  if (!t) throw new OpenApiError('Paste an OpenAPI or Swagger document.');
  if (t[0] === '{') {
    if (t.length > MAX_JSON) throw new OpenApiError('That is too large for this page.');
    try { return JSON.parse(t); } catch (e) { throw new OpenApiError(`Not valid JSON: ${(e as Error).message}`); }
  }
  if (t.length > MAX_YAML) throw new OpenApiError('That is too large for this page.');
  const doc = parseDocument(t, { merge: true });
  if (doc.errors.length) throw new OpenApiError(`Not valid YAML: ${doc.errors[0].message.split('\n')[0]}`);
  try { return doc.toJS({ maxAliasCount: 100 }); } catch { throw new OpenApiError('Too many aliases: this looks like an alias bomb, so it was not expanded.'); }
}

/** Follows a local reference such as #/components/schemas/Pet. Remote references are never followed. */
export function deref(root: Obj, node: unknown, seen = 0): unknown {
  let cur = node;
  for (let i = 0; i < 20 && isObj(cur) && typeof cur['$ref'] === 'string'; i++) {
    const ref = cur['$ref'];
    if (!ref.startsWith('#/')) return { description: `External reference (not loaded): ${ref}` };
    let target: unknown = root;
    for (const part of ref.slice(2).split('/')) {
      let dec = part;
      try { dec = decodeURIComponent(part); } catch { /* keep as written */ }
      const key = dec.replace(/~1/g, '/').replace(/~0/g, '~');
      target = (isObj(target) || Array.isArray(target)) && Object.hasOwn(target, key) ? (target as Obj)[key] : undefined;
    }
    cur = target;
  }
  return seen > 100 ? undefined : cur;
}

const refName = (node: unknown): string => (isObj(node) && typeof node['$ref'] === 'string' ? node['$ref'].split('/').pop() ?? '' : '');

function typeOf(s: Obj): string {
  const t = s['type'];
  let base = Array.isArray(t) ? t.map(str).join(' | ') : str(t);
  if (!base) base = s['properties'] ? 'object' : s['items'] ? 'array' : s['enum'] ? 'enum' : s['oneOf'] ? 'oneOf' : s['anyOf'] ? 'anyOf' : s['allOf'] ? 'allOf' : 'any';
  return base;
}

const MAX_DEPTH = 6;
const MAX_CHILDREN = 60;

const MAX_NODES = 1500;
interface Budget { n: number }

export function schemaTree(root: Obj, schema: unknown, name = '', required = false, path: string[] = [], depth = 0, budget: Budget = { n: 0 }): SchemaNode {
  budget.n++;
  const rn = refName(schema);
  const s0 = deref(root, schema);
  const s: Obj = isObj(s0) ? s0 : {};
  const node: SchemaNode = { name, type: typeOf(s), required, description: str(s['description']), notes: [], children: [], more: false };
  if (rn) node.notes.push(rn);
  if (s['format']) node.notes.push(str(s['format']));
  if (Array.isArray(s['enum'])) node.notes.push('one of: ' + s['enum'].slice(0, 12).map(str).join(', ') + (s['enum'].length > 12 ? ', …' : ''));
  if (s['nullable'] === true) node.notes.push('nullable');
  if (s['readOnly'] === true) node.notes.push('read only');
  if (typeof s['default'] !== 'undefined' && typeof s['default'] !== 'object') node.notes.push(`default: ${str(s['default'])}`);
  const key = rn || '';
  if (key && path.includes(key)) { node.more = true; return node; }
  if (budget.n > MAX_NODES) { node.more = true; return node; }
  if (depth >= MAX_DEPTH) { node.more = isObj(s['properties']) || !!s['items'] || !!s['allOf']; return node; }
  const next = key ? [...path, key] : path;
  const parts: Obj[] = [s];
  if (Array.isArray(s['allOf'])) for (const p of s['allOf']) { const d = deref(root, p); if (isObj(d)) parts.push(d); }
  for (const part of parts) {
    const req = new Set(Array.isArray(part['required']) ? part['required'].map(str) : []);
    const props = part === s ? s['properties'] : part['properties'];
    if (isObj(props)) {
      let n = 0;
      for (const [k, v] of Object.entries(props)) {
        if (n++ >= MAX_CHILDREN) { node.more = true; break; }
        node.children.push(schemaTree(root, v, k, req.has(k), next, depth + 1, budget));
      }
    }
  }
  const items = s['items'];
  if (items) node.children.push(schemaTree(root, items, '[item]', false, next, depth + 1, budget));
  for (const k of ['oneOf', 'anyOf'] as const) {
    const list = s[k];
    if (Array.isArray(list)) list.slice(0, 12).forEach((v, i) => node.children.push(schemaTree(root, v, `${k}[${i}]`, false, next, depth + 1, budget)));
  }
  if (isObj(s['additionalProperties'])) node.children.push(schemaTree(root, s['additionalProperties'], '[key]', false, next, depth + 1, budget));
  return node;
}

/** A sample value built from the schema's example, default, enum or type. */
export function exampleFor(root: Obj, schema: unknown, path: string[] = [], depth = 0, budget: Budget = { n: 0 }): unknown {
  if (++budget.n > MAX_NODES) return null;
  const rn = refName(schema);
  const s0 = deref(root, schema);
  if (!isObj(s0)) return null;
  const s = s0;
  if (s['example'] !== undefined) return s['example'];
  if (s['default'] !== undefined) return s['default'];
  if (Array.isArray(s['enum']) && s['enum'].length) return s['enum'][0];
  if (rn && path.includes(rn)) return null;
  if (depth > 6) return null;
  const next = rn ? [...path, rn] : path;
  if (Array.isArray(s['allOf'])) {
    const merged: Obj = Object.create(null);
    for (const p of s['allOf']) { const v = exampleFor(root, p, next, depth + 1, budget); if (isObj(v)) Object.assign(merged, v); }
    if (isObj(s['properties'])) for (const [k, v] of Object.entries(s['properties'])) if (k !== '__proto__') merged[k] = exampleFor(root, v, next, depth + 1, budget);
    return merged;
  }
  for (const k of ['oneOf', 'anyOf'] as const) { const l = s[k]; if (Array.isArray(l) && l.length) return exampleFor(root, l[0], next, depth + 1, budget); }
  const t = Array.isArray(s['type']) ? str(s['type'].find((x) => x !== 'null')) : str(s['type']);
  if (isObj(s['properties']) || t === 'object') {
    const o: Obj = Object.create(null);
    let n = 0;
    if (isObj(s['properties'])) for (const [k, v] of Object.entries(s['properties'])) { if (n++ >= 30) break; if (k === '__proto__') continue; o[k] = exampleFor(root, v, next, depth + 1, budget); }
    return o;
  }
  if (t === 'array' || s['items']) return [exampleFor(root, s['items'], next, depth + 1, budget)];
  switch (t) {
    case 'string': return s['format'] === 'date-time' ? '2024-01-01T00:00:00Z' : s['format'] === 'date' ? '2024-01-01' : s['format'] === 'uuid' ? '00000000-0000-0000-0000-000000000000' : s['format'] === 'email' ? 'user@example.com' : 'string';
    case 'integer': return 0;
    case 'number': return 0;
    case 'boolean': return true;
    default: return null;
  }
}

const safe = (o: unknown): string => { try { return JSON.stringify(o, null, 2) ?? ''; } catch { return ''; } };

function bodies(root: Obj, content: unknown, swagger2Schema?: unknown, produces: string[] = []): Body[] {
  const out: Body[] = [];
  if (isObj(content)) {
    for (const [ct, m0] of Object.entries(content)) {
      const m = deref(root, m0);
      if (!isObj(m)) continue;
      const schema = m['schema'];
      const ex = m['example'] !== undefined ? m['example'] : isObj(m['examples']) && Object.values(m['examples'])[0] !== undefined ? (() => { const first = deref(root, Object.values(m['examples'] as Obj)[0]); return isObj(first) ? first['value'] : undefined; })() : undefined;
      out.push({ contentType: ct, schema: schema ? schemaTree(root, schema) : null, example: ex !== undefined ? safe(ex) : schema ? safe(exampleFor(root, schema)) : '' });
    }
  } else if (swagger2Schema) {
    const ct = produces[0] ?? 'application/json';
    out.push({ contentType: ct, schema: schemaTree(root, swagger2Schema), example: safe(exampleFor(root, swagger2Schema)) });
  }
  return out;
}

function params(root: Obj, list: unknown): Param[] {
  const out: Param[] = [];
  if (!Array.isArray(list)) return out;
  for (const p0 of list) {
    const p = deref(root, p0);
    if (!isObj(p) || typeof p['name'] !== 'string') continue;
    const sch = isObj(p['schema']) ? (deref(root, p['schema']) as Obj) : p;
    out.push({ name: p['name'], in: str(p['in']), required: p['required'] === true || p['in'] === 'path', type: isObj(sch) ? typeOf(sch) + (sch['format'] ? ` (${str(sch['format'])})` : '') : 'any', description: str(p['description']) });
  }
  return out;
}

const shq = (v: string): string => "'" + v.replace(/[\r\n\0]/g, ' ').replace(/'/g, "'\\''") + "'";

function curlFor(base: string, method: string, path: string, ps: Param[], body: Body | null): string {
  const q = ps.filter((p) => p.in === 'query' && p.required).map((p) => `${encodeURIComponent(p.name)}=value`).join('&');
  const url = base.replace(/\/+$/, '') + path.replace(/\{([^}]+)\}/g, '<$1>') + (q ? '?' + q : '');
  const parts = [`curl -X ${method.toUpperCase()} ${shq(url)}`];
  for (const p of ps) if (p.in === 'header' && p.required) parts.push(`-H ${shq(p.name + ': value')}`);
  if (body) {
    parts.push(`-H ${shq('Content-Type: ' + body.contentType)}`);
    if (body.example && /json/.test(body.contentType)) parts.push(`-d ${shq(body.example.replace(/\s*\n\s*/g, ' '))}`);
  }
  return parts.join(' \\\n  ');
}

export function summarize(spec: unknown): Summary {
  if (!isObj(spec)) throw new OpenApiError('This is not an OpenAPI document.');
  const root = spec;
  const v3 = str(root['openapi']);
  const v2 = str(root['swagger']);
  if (!v3 && !v2) throw new OpenApiError('This does not look like OpenAPI or Swagger: no "openapi" or "swagger" field.');
  if (!isObj(root['paths'])) throw new OpenApiError('The document has no "paths".');
  const info = isObj(root['info']) ? root['info'] : {};
  const servers: Summary['servers'] = [];
  if (Array.isArray(root['servers'])) for (const s of root['servers']) if (isObj(s) && typeof s['url'] === 'string') servers.push({ url: s['url'], description: str(s['description']) });
  if (v2 && !servers.length) {
    const schemes = Array.isArray(root['schemes']) ? root['schemes'].map(str) : ['https'];
    servers.push({ url: `${schemes[0] ?? 'https'}://${str(root['host']) || 'localhost'}${str(root['basePath'])}`, description: '' });
  }
  const base = servers[0]?.url ?? '';
  const tags: Summary['tags'] = [];
  if (Array.isArray(root['tags'])) for (const t of root['tags']) if (isObj(t) && typeof t['name'] === 'string') tags.push({ name: t['name'], description: str(t['description']) });
  const operations: Operation[] = [];
  const rootProduces = Array.isArray(root['produces']) ? root['produces'].map(str) : [];
  const rootConsumes = Array.isArray(root['consumes']) ? root['consumes'].map(str) : [];
  const rootSec = Array.isArray(root['security']) ? root['security'] : [];
  for (const [path, item0] of Object.entries(root['paths'])) {
    const item = deref(root, item0);
    if (!isObj(item)) continue;
    for (const method of METHODS) {
      const op = item[method];
      if (!isObj(op)) continue;
      const all = params(root, [...(Array.isArray(item['parameters']) ? item['parameters'] : []), ...(Array.isArray(op['parameters']) ? op['parameters'] : [])]);
      const byKey = new Map(all.map((x) => [`${x.in}:${x.name}`, x])); // the operation's own entry wins over the path-level one
      const ps = [...byKey.values()].filter((x) => x.in !== 'body');
      let requestBody: Operation['requestBody'] = null;
      if (isObj(op['requestBody'])) {
        const rb = deref(root, op['requestBody']);
        if (isObj(rb)) requestBody = { required: rb['required'] === true, bodies: bodies(root, rb['content']) };
      } else if (v2) {
        const bp = [...(Array.isArray(item['parameters']) ? item['parameters'] : []), ...(Array.isArray(op['parameters']) ? op['parameters'] : [])].map((p) => deref(root, p)).find((p) => isObj(p) && p['in'] === 'body');
        if (isObj(bp)) requestBody = { required: bp['required'] === true, bodies: bodies(root, undefined, bp['schema'], Array.isArray(op['consumes']) ? op['consumes'].map(str) : rootConsumes) };
      }
      const responses: Response[] = [];
      if (isObj(op['responses'])) {
        for (const [status, r0] of Object.entries(op['responses'])) {
          const r = deref(root, r0);
          if (!isObj(r)) continue;
          responses.push({ status, description: str(r['description']), bodies: bodies(root, r['content'], r['schema'], Array.isArray(op['produces']) ? op['produces'].map(str) : rootProduces) });
        }
      }
      const sec = Array.isArray(op['security']) ? op['security'] : rootSec;
      const security = [...new Set(sec.flatMap((s) => (isObj(s) ? Object.keys(s) : [])))];
      operations.push({
        id: `${method} ${path}`, method, path, summary: str(op['summary']), description: str(op['description']),
        tags: Array.isArray(op['tags']) && op['tags'].length ? op['tags'].map(str) : [], deprecated: op['deprecated'] === true,
        params: ps, requestBody, responses, security, curl: curlFor(base, method, path, ps, requestBody?.bodies[0] ?? null),
      });
    }
  }
  const schemas: Summary['schemas'] = [];
  const defs = isObj(root['components']) && isObj(root['components']['schemas']) ? root['components']['schemas'] : isObj(root['definitions']) ? root['definitions'] : {};
  let n = 0;
  for (const [name, s] of Object.entries(defs)) { if (n++ >= 1000) break; schemas.push({ name, node: schemaTree(root, s, name) }); }
  return { version: v3 || v2, title: str(info['title']), apiVersion: str(info['version']), description: str(info['description']), servers, tags, operations, schemas };
}

/** Which operations match the search text (path, summary, id, tags) and, optionally, one method. */
export function filterOperations(ops: readonly Operation[], query: string, method: Method | ''): Operation[] {
  const q = query.trim().toLowerCase();
  return ops.filter((o) => (!method || o.method === method) && (!q || `${o.method} ${o.path} ${o.summary} ${o.tags.join(' ')}`.toLowerCase().includes(q)));
}

export const SAMPLE = `openapi: 3.0.3
info:
  title: Pet store
  version: 1.0.0
  description: A small example API.
servers:
  - url: https://api.example.com/v1
tags:
  - name: pets
    description: Everything about pets
paths:
  /pets:
    get:
      tags: [pets]
      summary: List pets
      parameters:
        - name: limit
          in: query
          schema: { type: integer, format: int32 }
          description: How many to return
      responses:
        '200':
          description: A list of pets
          content:
            application/json:
              schema:
                type: array
                items: { $ref: '#/components/schemas/Pet' }
    post:
      tags: [pets]
      summary: Add a pet
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: '#/components/schemas/NewPet' }
      responses:
        '201': { description: Created }
        '400': { description: Invalid input }
  /pets/{petId}:
    get:
      tags: [pets]
      summary: Get one pet
      parameters:
        - name: petId
          in: path
          required: true
          schema: { type: string }
      responses:
        '200':
          description: The pet
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Pet' }
        '404': { description: Not found }
components:
  schemas:
    NewPet:
      type: object
      required: [name]
      properties:
        name: { type: string, example: Rex }
        tag: { type: string }
    Pet:
      allOf:
        - $ref: '#/components/schemas/NewPet'
        - type: object
          properties:
            id: { type: integer, format: int64 }
            status: { type: string, enum: [available, sold] }
`;
