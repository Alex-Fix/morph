// Tools by their id, the short aliases of tools.json and their English name. Pure.
import type { Tool } from "./tools.ts";

/** 0 when the tool does not match the term. Higher is better. */
export function scoreTool(tool: Tool, term: string): number {
  const id = tool.id.toLowerCase();
  const name = tool.name.toLowerCase();
  const aliases = tool.aliases.map((alias) => alias.toLowerCase());
  if (id === term) return 100;
  if (aliases.includes(term)) return 90;
  if (id.startsWith(term)) return 80;
  if (aliases.some((alias) => alias.startsWith(term))) return 70;
  if (name.startsWith(term)) return 60;
  if (name.split(/[^a-z0-9]+/).some((word) => word.startsWith(term))) return 50;
  if (name.includes(term)) return 40;
  if (aliases.some((alias) => alias.includes(term))) return 30;
  return 0;
}

/** Tools for a term, best first; ties keep the registry order. */
export function rankTools(term: string, tools: readonly Tool[], limit = tools.length): Tool[] {
  const t = term.trim().toLowerCase();
  if (t === "") return [];
  return tools
    .map((tool, index) => ({ tool, index, score: scoreTool(tool, t) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((row) => row.tool);
}

/**
 * Score of an id or an alias, or the start of one ("json", "jwt", "backg"). The start of a name is only a suggestion:
 * names are phrases, so "edit" would open "Edit a CSV file".
 */
const NAMES_A_TOOL = 70;
/** With text after the first word, only an exact id or alias names the tool ("m for the win" is text, not "format"). */
export const NAMES_EXACTLY = 90;

/**
 * What was typed after the keyword: the first word names a tool when it is an exact id or alias (or, when it stands
 * alone, the start of an id or an alias); anything else is text for the picker. The rest after the word is the text.
 */
export function parseInput(input: string, tools: readonly Tool[]): { tool: Tool | undefined; text: string } {
  const trimmed = input.trimStart();
  const match = /^(\S+)(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (match === null) return { tool: undefined, text: "" };
  const [, word = "", rest = ""] = match;
  const text = rest.trim() === "" ? "" : rest;
  const tool = rankTools(word, tools, 1)[0];
  const needed = text === "" ? NAMES_A_TOOL : NAMES_EXACTLY;
  if (tool === undefined || scoreTool(tool, word.toLowerCase()) < needed) {
    return { tool: undefined, text: trimmed.trim() };
  }
  return { tool, text };
}
