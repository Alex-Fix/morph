/** The matcher behind all three search boxes. Pure: no Angular, no DOM. */

/** Longer queries are cut: nobody types one, and pasted text must stay cheap. */
export const MAX_QUERY = 100;
/** Words from this length on may differ in their last two letters ("images" finds "image"). */
const LONG_WORD = 6;
/** Queries with this many words may have one word that matches nothing. */
const MISS_FROM = 3;

const LETTERS: Readonly<Record<string, string>> = { ł: 'l', ß: 'ss', ı: 'i', œ: 'oe', æ: 'ae', ø: 'o', ґ: 'г' };

/** Lower case, without accents, so "zdjęcie", "ZDJECIE" and "Zdjęcie" are the same. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/(?<![\p{L}\p{N}])c ?#/gu, 'csharp') // the sign would be dropped, and "c" is no word
    .replace(/(?<![\p{L}\p{N}])\.net(?![\p{L}\p{N}])/gu, ' dotnet')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[łßıœæøґ]/g, (c) => LETTERS[c]!)
    // Inside a Ukrainian word the apostrophe is part of the spelling (об'єднати): every kind of it, and none, are the same.
    // Elsewhere it separates words (l'image, PDF'yi), which `split` does for every kind.
    .replace(/(\p{Script=Cyrillic})['’‘ʼ`´](?=\p{Script=Cyrillic})/gu, '$1')
    .replace(/ʼ/g, ' ');
}

/** English names people type in Cyrillic letters, folded, with or without a case ending ("пдфи", "ворді"). */
const LOANWORDS: readonly (readonly [RegExp, string])[] = [[/^пдф\p{L}{0,3}$/u, 'pdf'], [/^ворд\p{L}{0,3}$/u, 'word'], [/^аифон\p{L}{0,3}$/u, 'iphone']];

/** The folded words of a text, in order. */
export function split(s: string): string[] {
  return fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => LOANWORDS.find(([r]) => r.test(w))?.[1] ?? w);
}

/** A word as it is written, with the apostrophes that are part of a Ukrainian one (об'єднати). */
export const WORD = /[\p{L}\p{N}\p{M}]+(?:(?<=\p{Script=Cyrillic})['’‘ʼ`´](?=\p{Script=Cyrillic})[\p{L}\p{M}]+)*/gu;

/** The words of a query without filler and repeats. When there is only filler, all of it counts. */
export function queryWords(query: string, filler: ReadonlySet<string>): string[] {
  const all = [...new Set(split(query.slice(0, MAX_QUERY)))];
  const kept = all.filter((w) => !filler.has(w));
  return kept.length ? kept : all;
}

/** Where words are searched, best place first: the label, the tool's name, the search words, the description. Each holds one word list per text. */
export type Places = readonly [label: Words, name: Words, words: Words, description: Words];
export type Words = readonly (readonly string[])[];

/** Whether `q` is the plural of a short `word`: "pdfs" and "pdf". Longer words are covered by the last two letters. */
export const isPlural = (q: string, word: string): boolean => q.length >= 4 && q.length === word.length + 1 && q.endsWith('s') && q.startsWith(word);

/** 0: `word` starts with `q`; 1: `q` is its plural, or a long `q` fits without its last two letters; -1: no match. */
export function matchWord(q: string, word: string): 0 | 1 | -1 {
  if (word.startsWith(q)) return 0;
  if (isPlural(q, word)) return 1;
  return q.length >= LONG_WORD && word.startsWith(q.slice(0, -2)) ? 1 : -1;
}

/** How many of the query words stand in this text in the order they were typed. */
export function inOrder(query: readonly string[], text: readonly string[]): number {
  const best = new Array<number>(text.length + 1).fill(0);
  for (const q of query) {
    let diagonal = 0;
    for (let i = 1; i <= text.length; i++) {
      const above = best[i]!;
      best[i] = matchWord(q, text[i - 1]!) >= 0 ? diagonal + 1 : Math.max(above, best[i - 1]!);
      diagonal = above;
    }
  }
  return best[text.length]!;
}

export interface Match {
  /** Query words found nowhere: 0, or 1 in a long query. */
  misses: number;
  /** The weakest place of the words found; lower is better. An inexact match is just behind an exact one in the same place. */
  rank: number;
  /** Query words found in the label. */
  inLabel: number;
  /** Most query words that stand in the typed order in one text. */
  order: number;
  found: readonly string[];
}

/** How well an entry fits, or null when it does not. */
export function match(query: readonly string[], places: Places): Match | null {
  const allowed = query.length >= MISS_FROM ? 1 : 0;
  const found: string[] = [];
  let rank = 0;
  let misses = 0;
  let inLabel = 0;
  for (const q of query) {
    let best = Infinity;
    for (let p = 0; p < places.length && p * 2 < best; p++) {
      for (const text of places[p]!) for (const w of text) {
        const m = matchWord(q, w);
        if (m >= 0) best = Math.min(best, p * 2 + m);
      }
    }
    if (best === Infinity) {
      if (++misses > allowed) return null;
    } else {
      found.push(q);
      if (best < 2) inLabel++;
      rank = Math.max(rank, best);
    }
  }
  if (!found.length) return null;
  return { misses, rank, found, inLabel, order: Math.max(...places.flat().map((text) => inOrder(query, text))) };
}

/**
 * Whether every word of the query is in one of these texts, for opening a result without asking. Stricter than `match`: no miss, a word of one or two
 * letters has to be the whole word ("jpg to p"), and filler alone, or a query too long to be read in full, never fits.
 */
export function everyWordFits(query: string, filler: ReadonlySet<string>, texts: Words): boolean {
  if (query.length > MAX_QUERY) return false;
  const words = queryWords(query, filler).filter((w) => !filler.has(w));
  return words.length > 0 && words.every((q) => texts.some((text) => text.some((w) => (q.length > 2 ? matchWord(q, w) >= 0 : w === q))));
}

export interface Hit<T> { item: T; match: Match }

/**
 * The entries that fit, best first: no miss, then place, then most words in the label, then typed order, then `boost`, then list order.
 * With `orderFirst` the typed order counts before the place.
 */
export function rankAll<T extends { places: Places }>(query: readonly string[], entries: readonly T[], boost: (item: T) => number = () => 0, orderFirst = false): Hit<T>[] {
  if (!query.length) return [];
  return entries
    .map((item) => ({ item, match: match(query, item.places) }))
    .filter((h): h is Hit<T> => h.match !== null)
    // Array.sort is stable, so equal entries keep the list order.
    .sort((a, b) => {
      const place = a.match.rank - b.match.rank;
      const order = b.match.order - a.match.order;
      return a.match.misses - b.match.misses || (orderFirst ? order || place : place || b.match.inLabel - a.match.inLabel || order) || boost(b.item) - boost(a.item);
    });
}
