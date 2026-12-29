// The three things the search offers for the page in front. Their words are messages, so they follow the browser's
// language: groups separated by "|". Every message holds the English words too (a test checks it).
import { isPlural, queryWords, split } from "../../web/src/app/core/search/match.ts";

export type ActionId = "capture-region" | "capture-visible" | "qr-page";

export interface Action {
  id: ActionId;
  /** The message with its name (the right-click menu's). */
  title: string;
  /** The message with its search words. */
  words: string;
  /** The query needs a word of each of the first groups: "page" alone is no screenshot, "qr code" alone not this page. */
  needs: 1 | 2;
}

export const ACTIONS: readonly Action[] = [
  { id: "capture-region", title: "menuCaptureRegion", words: "searchCaptureRegion", needs: 1 },
  { id: "capture-visible", title: "menuCaptureVisible", words: "searchCaptureVisible", needs: 1 },
  { id: "qr-page", title: "menuQrPage", words: "searchQrPage", needs: 2 },
];

export const findAction = (id: unknown): Action | undefined => ACTIONS.find((action) => action.id === id);

/**
 * Whether a typed word is this one. Stricter than the search for tools, because Enter then acts on the page: the whole
 * word, its plural with s, or its start with at least 5 letters and at most 2 to go. So "screensh" is a screenshot, but
 * "cap" is not "capture" and "bild" (picture) is not "bildschirmfoto".
 */
const isWord = (typed: string, word: string): boolean =>
  typed === word ||
  isPlural(typed, word) ||
  (typed.length >= 5 && word.length - typed.length <= 2 && word.startsWith(typed));

/** The actions that every word of the query fits: those named like that first, then in list order. */
export function findActions(query: string, filler: ReadonlySet<string>, t: (key: string) => string): Action[] {
  const words = queryWords(query, filler).filter((word) => !filler.has(word));
  if (words.length === 0) return [];
  const isIn = (word: string, group: readonly string[]) => group.some((x) => isWord(word, x));
  const title = (action: Action) => split(t(action.title));
  const named = (action: Action) => words.every((word) => isIn(word, title(action)));
  return ACTIONS.filter((action) => {
    const groups = t(action.words)
      .split("|")
      .map((group) => split(group));
    const all = [...title(action), ...groups.flat()];
    return (
      words.every((word) => isIn(word, all)) &&
      groups.slice(0, action.needs).every((group) => words.some((word) => isIn(word, group)))
    );
  }).sort((a, b) => Number(named(b)) - Number(named(a)));
}
