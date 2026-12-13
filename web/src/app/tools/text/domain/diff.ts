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
