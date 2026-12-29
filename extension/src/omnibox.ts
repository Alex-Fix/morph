// Address-bar keyword "m": the suggestion rows. Pure; the browser wiring is in background/, the search in finder.ts.
import { rowContent, type Finder, type Row, type Target } from "./finder.ts";
import type { Tool } from "./tools.ts";

export const MAX_SUGGESTIONS = 5;

export interface Suggestion {
  content: string;
  description: string;
}

export function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

type Translate = (key: string, substitution?: string) => string;

/** A row: what it does, then where: the tool, or the page in front. */
function describe(row: Row, finder: Finder, t: Translate): string {
  const tool = finder.toolOf(row);
  let more: string;
  if (tool === undefined) more = t("omniboxOnPage");
  else if (row.kind !== "tool") more = finder.toolName(tool);
  else more = row.text === "" ? row.tool.route : t("omniboxWithText");
  return `<match>${escapeXml(finder.label(row))}</match> <dim>· ${escapeXml(more)}</dim>`;
}

/** The first row, the one the browser marks while the person types: what Enter will do. */
export function describeEnter(input: string, finder: Finder, t: Translate): string {
  if (input.trim() === "") return escapeXml(t("omniboxHint"));
  const target: Target = finder.target(input);
  return target.kind === "text"
    ? t("omniboxSearch", `<match>${escapeXml(target.text)}</match>`)
    : describe(target, finder, t);
}

/**
 * The rows under the first one. Empty input lists the recent tools. `content` is what onInputEntered receives
 * (rowContent). The row that Enter opens already stands first, so it is not repeated.
 */
export function buildSuggestions(
  input: string,
  finder: Finder,
  recent: readonly string[],
  tools: readonly Tool[],
  t: Translate,
): Suggestion[] {
  if (input.trim() === "") {
    return recent
      .map((id) => tools.find((tool) => tool.id === id))
      .filter((tool): tool is Tool => tool !== undefined)
      .slice(0, MAX_SUGGESTIONS)
      .map((tool) => ({
        content: tool.id,
        description: `<match>${escapeXml(finder.toolName(tool.id))}</match> <dim>· ${escapeXml(t("omniboxRecent"))}</dim>`,
      }));
  }
  const target = finder.target(input);
  const first = target.kind === "text" ? undefined : rowContent(target);
  return finder
    .rows(input, MAX_SUGGESTIONS, { recent, withText: true })
    .map((row) => ({ content: rowContent(row), description: describe(row, finder, t) }))
    .filter((row) => row.content !== first);
}
