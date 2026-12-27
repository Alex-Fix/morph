import { MAX_QUERY, matchWord, split } from './match';

/** Typing mistakes. Pure: no Angular, no DOM. Used only when a search finds nothing, so it never changes a result. */

/** Shorter words are never corrected: too many other words are one letter away. */
const ONE_FROM = 4;
/** From this length on two letters may be wrong. */
const TWO_FROM = 8;
/** A word, with the apostrophes that are part of a Ukrainian one (об'єднати). */
const WORD = /[\p{L}\p{N}\p{M}]+(?:(?<=\p{Script=Cyrillic})['’‘ʼ`´](?=\p{Script=Cyrillic})[\p{L}\p{M}]+)*/gu;

/** The words of the index by their first letter: folded, and as they are written. */
export type Vocabulary = ReadonlyMap<string, ReadonlyMap<string, string>>;

/** Every word in these texts. Where two words fold to the same letters, the first way of writing it is shown. */
export function vocabulary(texts: readonly string[]): Vocabulary {
  const all = new Map<string, Map<string, string>>();
  for (const text of texts) for (const [written] of text.matchAll(WORD)) {
    const [word, ...rest] = split(written);
    if (!word || rest.length) continue;
    let same = all.get(word[0]);
    if (!same) all.set(word[0], (same = new Map()));
    if (!same.has(word)) same.set(word, written.toLowerCase());
  }
  return all;
}

/** Wrong, missing, extra and swapped letters between two words, or `max` + 1 when there are more than `max`. */
export function mistakes(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let older: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    older = last;
    last = row;
  }
  return last[b.length];
}

/** Between words with as many mistakes, the likelier slip: swapped letters, then a missing or extra one, then a wrong one. */
const slip = (a: string, b: string): number => (a.length !== b.length ? 1 : [...a].sort().join() === [...b].sort().join() ? 0 : 2);

/** The known word closest to this one, or null when it is known, too short or too far off. The first letter has to be right. */
function closest(word: string, known: Vocabulary, exact: boolean): string | null {
  if (word.length < ONE_FROM || /\d/.test(word)) return null;
  const same = known.get(word[0]);
  if (!same) return null;
  const max = word.length >= TWO_FROM ? 2 : 1;
  let best: string | null = null;
  let least = max + 1;
  let kind = 0;
  for (const [w, written] of same) {
    if (exact ? w.startsWith(word) : matchWord(word, w) >= 0) return null;
    const n = mistakes(word, w, max);
    if (n > max || n > least) continue;
    const s = slip(word, w);
    if (n < least || s < kind) {
      least = n;
      kind = s;
      best = written;
    }
  }
  return best;
}

/**
 * The query with its unknown words replaced by the closest known ones, or null when there is nothing to replace.
 * A word is known when the search would match it to one; with `exact` its last two letters count as well.
 */
export function correct(query: string, known: Vocabulary, exact = false): string | null {
  let changed = false;
  const better = query.trim().slice(0, MAX_QUERY).replace(WORD, (written) => {
    const [word, ...rest] = split(written);
    const other = word && !rest.length ? closest(word, known, exact) : null;
    if (other === null) return written;
    changed = true;
    return other;
  });
  return changed ? better : null;
}
