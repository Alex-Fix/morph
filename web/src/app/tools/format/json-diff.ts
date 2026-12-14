export class DiffError extends Error {}

export type ChangeKind = 'added' | 'removed' | 'changed';
export interface Change { path: string; kind: ChangeKind; before?: string; after?: string }
export interface JsonDiff { changes: Change[]; truncated: boolean; identical: boolean }

const MAX_CHANGES = 2000;
const MAX_DEPTH = 200;
const MAX_VALUE_CHARS = 120;

export function parseSide(text: string, side: string): unknown {
  if (text.trim() === '') throw new DiffError(`Paste the ${side} JSON.`);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new DiffError(`The ${side} JSON is not valid: ${e instanceof Error ? e.message : 'parse error'}`);
  }
}

type Kind = 'object' | 'array' | 'null' | 'string' | 'number' | 'boolean';
function kindOf(v: unknown): Kind {
  return v === null ? 'null' : Array.isArray(v) ? 'array' : (typeof v as Kind);
}

function show(v: unknown): string {
  const s = JSON.stringify(v) ?? 'undefined';
  return s.length > MAX_VALUE_CHARS ? `${s.slice(0, MAX_VALUE_CHARS)}…` : s;
}

const IDENT = /^[A-Za-z_$][\w$]*$/;
export function joinPath(parent: string, key: string | number): string {
  if (typeof key === 'number') return `${parent}[${key}]`;
  return IDENT.test(key) ? (parent === '' ? key : `${parent}.${key}`) : `${parent}[${JSON.stringify(key)}]`;
}

/** Compares two parsed JSON values. Object key order does not matter; array items are compared by position. */
export function diffJson(a: unknown, b: unknown): JsonDiff {
  const changes: Change[] = [];
  let truncated = false;
  const push = (c: Change) => {
    if (changes.length >= MAX_CHANGES) truncated = true;
    else changes.push(c);
  };
  const walk = (x: unknown, y: unknown, path: string, depth: number) => {
    if (truncated) return;
    const label = path === '' ? '(whole document)' : path;
    if (depth > MAX_DEPTH) {
      // Too deep to walk safely, so compare the text of both sides instead.
      let same = false;
      try {
        same = JSON.stringify(x) === JSON.stringify(y);
      } catch { /* nested beyond what the browser can serialise */ }
      if (!same) push({ path: label, kind: 'changed', before: '(nested too deeply to show)', after: '(nested too deeply to show)' });
      return;
    }
    const kx = kindOf(x), ky = kindOf(y);
    if (kx !== ky) return push({ path: label, kind: 'changed', before: show(x), after: show(y) });
    if (kx === 'object') {
      const ox = x as Record<string, unknown>, oy = y as Record<string, unknown>;
      const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
      for (const k of Object.keys(ox)) {
        if (truncated) return;
        if (!has(oy, k)) push({ path: joinPath(path, k), kind: 'removed', before: show(ox[k]) });
        else walk(ox[k], oy[k], joinPath(path, k), depth + 1);
      }
      for (const k of Object.keys(oy)) if (!truncated && !has(ox, k)) push({ path: joinPath(path, k), kind: 'added', after: show(oy[k]) });
    } else if (kx === 'array') {
      const ax = x as unknown[], ay = y as unknown[];
      const n = Math.max(ax.length, ay.length);
      for (let i = 0; i < n && !truncated; i++) {
        if (i >= ay.length) push({ path: joinPath(path, i), kind: 'removed', before: show(ax[i]) });
        else if (i >= ax.length) push({ path: joinPath(path, i), kind: 'added', after: show(ay[i]) });
        else walk(ax[i], ay[i], joinPath(path, i), depth + 1);
      }
    } else if (x !== y) {
      push({ path: label, kind: 'changed', before: show(x), after: show(y) });
    }
  };
  walk(a, b, '', 0);
  return { changes, truncated, identical: changes.length === 0 };
}
