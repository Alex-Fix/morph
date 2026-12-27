import { WORD, fold, matchWord, split } from './match';

/** A piece of a label, and whether it is what was typed. */
export interface Piece { text: string; bold: boolean }

/** Part of a word counts from this length on, as in the search ("konverter" in "Bildkonverter"). */
const INSIDE_FROM = 4;

/** Letters `[from, to)` of a folded word that one of the query words stands for. */
function matched(word: string, query: readonly string[]): [number, number] {
  let to = 0;
  for (const q of query) {
    const m = matchWord(q, word);
    if (m < 0) continue;
    let n = 0;
    while (n < q.length && q[n] === word[n]) n++;
    to = Math.max(to, n);
  }
  if (to) return [0, to];
  for (const q of query) {
    const i = q.length >= INSIDE_FROM ? word.indexOf(q) : -1;
    if (i >= 0) return [i, i + q.length];
  }
  return [0, 0];
}

/**
 * The label in pieces, with the letters that match the query words marked. `query` is folded (`queryWords`), the label is not:
 * "gross" marks "Groß", and "l" marks "ł". Joined, the pieces are always the label again. Words that were found in the hidden
 * search words mark nothing.
 */
export function highlight(label: string, query: readonly string[]): Piece[] {
  const marks: [number, number][] = [];
  for (const m of label.matchAll(WORD)) {
    // For every letter of the folded word, where the written letter it comes from starts and ends. One can give two (ß), or none (a loose accent).
    let folded = '';
    const starts: number[] = [], ends: number[] = [];
    let at = m.index;
    for (const c of m[0]) {
      const f = fold(c).replace(/[^\p{L}\p{N}]/gu, '');
      for (let i = 0; i < f.length; i++) { starts.push(at); ends.push(at + c.length); }
      at += c.length;
      if (ends.length && /^\p{M}$/u.test(c)) ends[ends.length - 1] = at;
      folded += f;
    }
    const known = split(m[0])[0];
    if (known !== folded) {
      // A name that counts as another word ("пдф" is "pdf"): its letters cannot be told apart.
      if (known && query.some((q) => matchWord(q, known) >= 0)) marks.push([m.index, at]);
      continue;
    }
    const [from, to] = matched(folded, query);
    if (to > from) marks.push([starts[from], ends[to - 1]]);
  }
  const out: Piece[] = [];
  let done = 0;
  for (const [from, to] of marks) {
    if (from > done) out.push({ text: label.slice(done, from), bold: false });
    out.push({ text: label.slice(from, to), bold: true });
    done = to;
  }
  if (done < label.length) out.push({ text: label.slice(done), bold: false });
  return out;
}
