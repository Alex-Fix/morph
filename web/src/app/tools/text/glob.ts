/** Glob patterns (as in .gitignore, shells and build tools) tested against a list of paths. Pure functions. */
export class GlobError extends Error {}

export interface GlobOptions { dot: boolean; caseSensitive: boolean; matchBase: boolean }
export const MAX_PATHS = 5000;
export const MAX_PATTERNS = 100;

type Tok = { k: 'c'; c: string } | { k: 'q' } | { k: 's' } | { k: 'set'; neg: boolean; items: string[]; ranges: [string, string][] };

/** Expands {a,b,c} (nested allowed) into several patterns. */
function braces(p: string, depth = 0): string[] {
  if (depth > 5) return [p];
  let open = -1, level = 0;
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') { if (level === 0) open = i; level++; }
    else if (c === '}' && level > 0) {
      level--;
      if (level === 0) {
        const inner = p.slice(open + 1, i);
        const parts: string[] = [];
        let d = 0, last = 0;
        for (let j = 0; j < inner.length; j++) {
          if (inner[j] === '\\') { j++; continue; }
          if (inner[j] === '{') d++;
          else if (inner[j] === '}') d--;
          else if (inner[j] === ',' && d === 0) { parts.push(inner.slice(last, j)); last = j + 1; }
        }
        parts.push(inner.slice(last));
        if (parts.length === 1) return braces(p.slice(0, open) + '\\{' + inner + '\\}' + p.slice(i + 1), depth + 1);
        const out: string[] = [];
        for (const part of parts) for (const rest of braces(p.slice(i + 1), depth + 1)) out.push(...braces(p.slice(0, open) + part, depth + 1).map((h) => h + rest));
        if (out.length > 200) throw new GlobError('This pattern expands to too many alternatives.');
        return out;
      }
    }
  }
  return [p];
}

/** One path segment of a pattern as tokens. `**` is handled a level up. */
function tokens(seg: string): Tok[] {
  const t: Tok[] = [];
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === '*') { if (t[t.length - 1]?.k !== 's') t.push({ k: 's' }); }
    else if (c === '?') t.push({ k: 'q' });
    else if (c === '\\' && i + 1 < seg.length) t.push({ k: 'c', c: seg[++i] });
    else if (c === '[') {
      let j = i + 1;
      const neg = seg[j] === '!' || seg[j] === '^';
      if (neg) j++;
      const items: string[] = [];
      const ranges: [string, string][] = [];
      let closed = false, first = true;
      for (; j < seg.length; j++) {
        let ch = seg[j];
        if (ch === ']' && !first) { closed = true; break; }
        first = false;
        if (ch === '\\' && j + 1 < seg.length) ch = seg[++j];
        if (seg[j + 1] === '-' && j + 2 < seg.length && seg[j + 2] !== ']') {
          let hi = seg[j + 2];
          j += 2;
          if (hi === '\\' && j + 1 < seg.length) hi = seg[++j];
          if (hi < ch) throw new GlobError(`The range ${ch}-${hi} is backwards.`);
          ranges.push([ch, hi]);
        } else items.push(ch);
      }
      if (!closed) t.push({ k: 'c', c: '[' });
      else { t.push({ k: 'set', neg, items, ranges }); i = j; }
    } else t.push({ k: 'c', c });
  }
  return t;
}

const fold = (s: string, cs: boolean) => (cs ? s : s.toLowerCase());

function inSet(t: Extract<Tok, { k: 'set' }>, ch: string, cs: boolean): boolean {
  const c = fold(ch, cs);
  const hit = t.items.some((x) => fold(x, cs) === c) || t.ranges.some(([a, b]) => (c >= fold(a, cs) && c <= fold(b, cs)) || (ch >= a && ch <= b));
  return hit !== t.neg;
}

/** Linear-time wildcard match of one segment: no backtracking blow-up however many stars there are. */
function segMatch(t: Tok[], s: string, o: GlobOptions): boolean {
  if (!o.dot && s.startsWith('.') && !(t[0]?.k === 'c' && t[0].c === '.')) return false;
  let i = 0, j = 0, star = -1, mark = 0;
  while (i < s.length) {
    const x = t[j];
    if (x && (x.k === 'q' || (x.k === 'c' && fold(x.c, o.caseSensitive) === fold(s[i], o.caseSensitive)) || (x.k === 'set' && inSet(x, s[i], o.caseSensitive)))) { i++; j++; }
    else if (x && x.k === 's') { star = j++; mark = i; }
    else if (star >= 0) { j = star + 1; i = ++mark; }
    else return false;
  }
  while (t[j]?.k === 's') j++;
  return j === t.length;
}

type Seg = Tok[] | '**';

function compileOne(p: string): Seg[] {
  const segs: Seg[] = [];
  for (const s of p.split('/')) {
    if (s === '') continue;
    if (s === '**') { if (segs[segs.length - 1] !== '**') segs.push('**'); } else segs.push(tokens(s));
  }
  return segs;
}

function matchSegs(P: Seg[], S: string[], o: GlobOptions): boolean {
  const memo = new Map<number, boolean>();
  const f = (pi: number, si: number): boolean => {
    const key = pi * (S.length + 1) + si;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let r: boolean;
    if (pi === P.length) r = si === S.length;
    else if (P[pi] === '**') {
      // A trailing "**" needs at least one more name; elsewhere it may match no folders at all.
      const ok = si < S.length && (o.dot || !S[si].startsWith('.'));
      if (pi === P.length - 1) r = ok;
      else r = f(pi + 1, si) || (ok && f(pi, si + 1));
    } else r = si < S.length && segMatch(P[pi] as Tok[], S[si], o) && f(pi + 1, si + 1);
    memo.set(key, r);
    return r;
  };
  return f(0, 0);
}

export interface Glob { source: string; negated: boolean; test(path: string): boolean }

export function compileGlob(source: string, o: GlobOptions): Glob {
  const negated = source.startsWith('!');
  let p = negated ? source.slice(1) : source;
  const anchored = p.startsWith('/');
  if (anchored) p = p.slice(1);
  const dirOnly = p.endsWith('/') && p.length > 1;
  if (dirOnly) p = p.slice(0, -1);
  if ((p.match(/\{/g) ?? []).length > 6) throw new GlobError('Use at most 6 brace groups in one pattern.');
  const alts = braces(p).map(compileOne);
  const base = o.matchBase && !p.includes('/') && !anchored;
  return {
    source,
    negated,
    test: (path) => {
      const segs = path.replace(/\\/g, '/').replace(/^\.\//, '').split('/').filter(Boolean);
      const target = base ? segs.slice(-1) : segs;
      if (alts.some((a) => matchSegs(a, target, o))) return true;
      if (!dirOnly) return false;
      // "build/" means the folder and everything inside it, at any depth unless it starts with "/".
      const dirs = segs.slice(0, -1);
      for (let a = 0; a < dirs.length; a++) {
        if (anchored && a > 0) break;
        for (let b = a + 1; b <= dirs.length; b++) if (alts.some((x) => matchSegs(x, dirs.slice(a, b), o))) return true;
      }
      return false;
    },
  };
}

export interface GlobRow { path: string; matched: boolean; by: string | null }
export interface GlobResult { rows: GlobRow[]; matched: number; truncated: boolean }

/** Patterns apply in order, one per line. A line that starts with "!" removes earlier matches (like .gitignore). */
export function runGlobs(patterns: string, paths: string, o: GlobOptions): GlobResult {
  const globs = patterns.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  if (globs.length > MAX_PATTERNS) throw new GlobError(`Use at most ${MAX_PATTERNS} patterns.`);
  const compiled = globs.map((g) => compileGlob(g, o));
  const all = paths.split('\n').map((l) => l.trim()).filter(Boolean);
  const truncated = all.length > MAX_PATHS;
  const list = all.slice(0, MAX_PATHS);
  const rows = list.map((path): GlobRow => {
    let by: string | null = null;
    for (const g of compiled) if (g.test(path)) by = g.negated ? null : g.source;
    return { path, matched: by !== null, by };
  });
  return { rows, matched: rows.filter((r) => r.matched).length, truncated };
}
