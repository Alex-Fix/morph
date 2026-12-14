export type DiffKind = 'same' | 'add' | 'del';
export interface DiffLine { kind: DiffKind; text: string; a: number | null; b: number | null }

export const MAX_LINES = 2000;

export class DiffError extends Error {}

/** Line diff using the longest common subsequence, after trimming the shared head and tail. */
export function diffLines(a: string, b: string): DiffLine[] {
  const x = a === '' ? [] : a.split(/\r?\n/);
  const y = b === '' ? [] : b.split(/\r?\n/);
  if (x.length > MAX_LINES || y.length > MAX_LINES) {
    throw new DiffError(`Too many lines to compare (limit ${MAX_LINES} per side).`);
  }
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  const xm = x.slice(head, x.length - tail);
  const ym = y.slice(head, y.length - tail);

  const n = xm.length, m = ym.length;
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = xm[i] === ym[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let ln = 1, rn = 1;
  const push = (kind: DiffKind, text: string) => {
    out.push({ kind, text, a: kind === 'add' ? null : ln, b: kind === 'del' ? null : rn });
    if (kind !== 'add') ln++;
    if (kind !== 'del') rn++;
  };
  for (let i = 0; i < head; i++) push('same', x[i]);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (xm[i] === ym[j]) { push('same', xm[i]); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) { push('del', xm[i]); i++; }
    else { push('add', ym[j]); j++; }
  }
  while (i < n) push('del', xm[i++]);
  while (j < m) push('add', ym[j++]);
  for (let k = x.length - tail; k < x.length; k++) push('same', x[k]);
  return out;
}

export function summary(d: readonly DiffLine[]): { added: number; removed: number } {
  return { added: d.filter((l) => l.kind === 'add').length, removed: d.filter((l) => l.kind === 'del').length };
}

/** A piece of a line. `changed` pieces are the words that differ from the paired line. */
export interface Seg { text: string; changed: boolean }

const TOKEN = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu;
const MAX_TOKENS = 200;

/** Word-level difference between two lines. Returns null when either line is too long to compare cheaply. */
export function wordSegments(a: string, b: string): { left: Seg[]; right: Seg[] } | null {
  const x = a.match(TOKEN) ?? [];
  const y = b.match(TOKEN) ?? [];
  if (x.length > MAX_TOKENS || y.length > MAX_TOKENS) return null;
  const n = x.length, m = y.length, w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const left: Seg[] = [], right: Seg[] = [];
  const add = (list: Seg[], text: string, changed: boolean) => {
    const last = list[list.length - 1];
    if (last && last.changed === changed) last.text += text;
    else list.push({ text, changed });
  };
  let i = 0, j = 0, shared = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) { if (x[i].trim() !== '') shared++; add(left, x[i], false); add(right, y[j], false); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) add(left, x[i++], true);
    else add(right, y[j++], true);
  }
  while (i < n) add(left, x[i++], true);
  while (j < m) add(right, y[j++], true);
  // Lines that share little are shown whole: highlighting nearly every word helps nobody.
  const words = x.filter((v) => v.trim() !== '').length + y.filter((v) => v.trim() !== '').length;
  if (words > 0 && (2 * shared) / words < 0.3) return null;
  return { left, right };
}

export interface DiffRow { kind: DiffKind; text: string; n: number | null; segs: Seg[] }
export interface SideRow { left: DiffRow | null; right: DiffRow | null }

/**
 * Lines laid out for a side-by-side view. A run of removed lines followed by added lines is paired up
 * line by line, and the words that changed inside each pair are marked.
 */
export function sideBySide(lines: readonly DiffLine[]): SideRow[] {
  const rows: SideRow[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.kind === 'same') { const whole = [{ text: l.text, changed: false }]; rows.push({ left: { kind: 'same', text: l.text, n: l.a, segs: whole }, right: { kind: 'same', text: l.text, n: l.b, segs: whole } }); i++; continue; }
    const dels: DiffLine[] = [], adds: DiffLine[] = [];
    while (i < lines.length && lines[i].kind === 'del') dels.push(lines[i++]);
    while (i < lines.length && lines[i].kind === 'add') adds.push(lines[i++]);
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
      const d = dels[k], a = adds[k];
      const left: DiffRow | null = d ? { kind: 'del', text: d.text, n: d.a, segs: [{ text: d.text, changed: false }] } : null;
      const right: DiffRow | null = a ? { kind: 'add', text: a.text, n: a.b, segs: [{ text: a.text, changed: false }] } : null;
      if (left && right) {
        const w = wordSegments(left.text, right.text);
        if (w) { left.segs = w.left; right.segs = w.right; }
      }
      rows.push({ left, right });
    }
  }
  return rows;
}
