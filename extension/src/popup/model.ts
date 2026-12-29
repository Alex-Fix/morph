// What the popup lists: the recent tools (or a short quick start) for an empty box, else what the search finds (an answer first).
import type { Finder, Row } from "../finder.ts";
import type { Tool } from "../tools.ts";

export const QUICK_START = ["json", "bgremove", "hash", "photo", "pdf"] as const;
export const MAX_RESULTS = 8;

export interface View {
  heading: "recent" | "quickStart" | "results";
  rows: Row[];
}

function byIds(ids: readonly string[], tools: readonly Tool[]): Row[] {
  return ids.flatMap((id): Row[] => {
    const tool = tools.find((x) => x.id === id);
    return tool ? [{ kind: "tool", tool, text: "" }] : [];
  });
}

export function popupView(
  query: string,
  recent: readonly string[],
  tools: readonly Tool[],
  finder: Finder,
  webPage = true,
): View {
  if (query.trim() !== "") return { heading: "results", rows: finder.rows(query, MAX_RESULTS, { recent, webPage }) };
  const known = byIds(recent, tools);
  return known.length > 0
    ? { heading: "recent", rows: known }
    : { heading: "quickStart", rows: byIds(QUICK_START, tools) };
}
