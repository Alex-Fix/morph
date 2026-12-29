// The three things the search offers for the page in front. Their words are messages, so they follow the browser's
// language: groups separated by "|". Every message holds the English words too (a test checks it).
import { everyWordFits, split } from "../../web/src/app/core/search/match.ts";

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

/** The actions that every word of the query fits: those named like that first, then in list order. */
export function findActions(query: string, filler: ReadonlySet<string>, t: (key: string) => string): Action[] {
  const words = split(query);
  const fits = (text: string, texts: readonly (readonly string[])[]) => everyWordFits(text, filler, texts);
  const title = (action: Action) => split(t(action.title));
  return ACTIONS.filter((action) => {
    const groups = t(action.words)
      .split("|")
      .map((group) => split(group));
    const needed = groups.slice(0, action.needs);
    return (
      fits(query, [title(action), ...groups]) && needed.every((group) => words.some((word) => fits(word, [group])))
    );
  }).sort((a, b) => Number(fits(query, [title(b)])) - Number(fits(query, [title(a)])));
}
