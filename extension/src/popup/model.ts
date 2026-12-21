// What the popup lists: the recent tools (or a short quick start) for an empty box, else the best matches.
import { rankTools } from "../omnibox.ts";
import type { Tool } from "../tools.ts";

export const QUICK_START = ["json", "bgremove", "hash", "photo", "pdf"] as const;
export const MAX_RESULTS = 8;

export interface View {
  heading: "recent" | "quickStart" | "results";
  tools: Tool[];
}

function byIds(ids: readonly string[], tools: readonly Tool[]): Tool[] {
  return ids.map((id) => tools.find((tool) => tool.id === id)).filter((tool): tool is Tool => tool !== undefined);
}

export function popupView(query: string, recent: readonly string[], tools: readonly Tool[]): View {
  if (query.trim() !== "") return { heading: "results", tools: rankTools(query, tools, MAX_RESULTS) };
  const known = byIds(recent, tools);
  return known.length > 0
    ? { heading: "recent", tools: known }
    : { heading: "quickStart", tools: byIds(QUICK_START, tools) };
}
