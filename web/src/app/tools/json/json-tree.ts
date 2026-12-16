/** Pure model of the collapsible JSON tree. No Angular and no DOM. */

export type NodeKind = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';

export interface TreeRow {
  /** Where the node is, e.g. "/tools/0". The same node keeps its path when the text is edited, so it stays open or closed. */
  path: string;
  /** Unique per row: a closing-bracket row shares its path with the node it closes. */
  id: string;
  depth: number;
  /** Property name, or null for the root and for array items (they show their index). */
  key: string | null;
  index: number | null;
  kind: NodeKind;
  /** A scalar as JSON text (strings with their quotes). Empty for objects and arrays. */
  text: string;
  /** Number of children of an object or array. */
  size: number;
  /** An object or array that can be collapsed. */
  expandable: boolean;
  collapsed: boolean;
  /** The closing bracket row of an open object or array. */
  close: '}' | ']' | null;
  /** Shown after the closing bracket or the value when another item follows. */
  comma: boolean;
}

export const MAX_TEXT = 300;
/** Deeper levels are not drawn (a 2 MB file of nested brackets could be a million levels deep and overflow the stack). */
export const MAX_DEPTH = 200;

function kindOf(v: unknown): NodeKind {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  switch (typeof v) {
    case 'object': return 'object';
    case 'string': return 'string';
    case 'number': return 'number';
    case 'boolean': return 'boolean';
    default: return 'null';
  }
}

export const childPath = (path: string, key: string | number) => `${path}/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`;

function scalarText(v: unknown): string {
  const t = JSON.stringify(v) ?? 'null';
  return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '…' : t;
}

/** A property name as JSON shows it (quoted and escaped), cut when very long. */
export function keyText(key: string): string {
  const t = JSON.stringify(key);
  return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '…"' : t;
}

export interface Flat { rows: TreeRow[]; truncated: boolean }

/** The rows that are visible with these nodes collapsed, at most `limit` of them (a huge document would otherwise freeze the page). */
export function flattenTree(root: unknown, collapsed: ReadonlySet<string>, limit: number): Flat {
  const rows: TreeRow[] = [];
  let truncated = false;
  const walk = (v: unknown, path: string, depth: number, key: string | null, index: number | null, comma: boolean): void => {
    if (rows.length >= limit) { truncated = true; return; }
    const kind = kindOf(v);
    if ((kind === 'object' || kind === 'array') && depth >= MAX_DEPTH) { rows.push({ path, id: 'n' + path, depth, key, index, kind: 'string', text: '…', size: 0, expandable: false, collapsed: false, close: null, comma }); truncated = true; return; }
    if (kind !== 'object' && kind !== 'array') {
      rows.push({ path, id: 'n' + path, depth, key, index, kind, text: scalarText(v), size: 0, expandable: false, collapsed: false, close: null, comma });
      return;
    }
    const entries: [string | number, unknown][] = kind === 'array' ? (v as unknown[]).map((x, i) => [i, x]) : Object.entries(v as object);
    const isCollapsed = collapsed.has(path) && entries.length > 0;
    rows.push({ path, id: 'n' + path, depth, key, index, kind, text: '', size: entries.length, expandable: entries.length > 0, collapsed: isCollapsed, close: null, comma: comma && (isCollapsed || entries.length === 0) });
    if (isCollapsed || entries.length === 0) return;
    entries.forEach(([k, x], i) => walk(x, childPath(path, k), depth + 1, kind === 'object' ? String(k) : null, kind === 'array' ? (k as number) : null, i < entries.length - 1));
    if (rows.length >= limit) { truncated = true; return; }
    rows.push({ path, id: 'c' + path, depth, key: null, index: null, kind, text: '', size: 0, expandable: false, collapsed: false, close: kind === 'array' ? ']' : '}', comma });
  };
  walk(root, '', 0, null, null, false);
  return { rows, truncated };
}

/** The path of every object or array that has children, for "Collapse all". The root stays open so the first level is always visible. */
export function containerPaths(root: unknown, includeRoot = false): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown, path: string, depth = 0) => {
    const k = kindOf(v);
    if ((k !== 'object' && k !== 'array') || depth >= MAX_DEPTH) return;
    const entries: [string | number, unknown][] = k === 'array' ? (v as unknown[]).map((x, i) => [i, x]) : Object.entries(v as object);
    if (!entries.length) return;
    if (path !== '' || includeRoot) out.add(path);
    for (const [key, x] of entries) walk(x, childPath(path, key), depth + 1);
  };
  walk(root, '');
  return out;
}
