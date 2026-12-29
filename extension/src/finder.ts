// The website's search (web/src/app/core/search, imported as it is) for the address bar and the popup: which rows are
// shown and what Enter opens. Pure and synchronous: Enter has to open the side panel in its own turn.
import {
  buildIndex,
  find,
  fitsFully,
  jobUrl,
  type Habits,
  type SearchIndex,
} from "../../web/src/app/core/search/search.ts";
import { JOBS, type Job } from "../../web/src/app/core/search/jobs.ts";
import { everyWordFits, MAX_QUERY, queryWords } from "../../web/src/app/core/search/match.ts";
import { findAction, findActions, type Action } from "./actions.ts";
import { NAMES_EXACTLY, parseInput, rankTools, scoreTool } from "./names.ts";
import { findTool, TOOLS, type Tool } from "./tools.ts";
import { createUnitAnswers, UNITS_PAGE, type UnitAnswer } from "./units.ts";

export type Row =
  | { kind: "answer"; answer: UnitAnswer }
  | { kind: "action"; action: Action }
  | { kind: "job"; job: Job }
  | { kind: "tool"; tool: Tool; text: string };
/** What Enter in the address bar does: a row, or Morph's picker with the text (no text: the home page). */
export type Target = Row | { kind: "text"; text: string };

export interface RowOptions {
  recent?: readonly string[];
  /** Offer the text after a tool's name to that tool (the address bar). */
  withText?: boolean;
  /** False where the page is known to have no web address: no "QR code of this page". */
  webPage?: boolean;
}

export interface Finder {
  /** The rows for a query, best first, at most `limit`. */
  rows(query: string, limit: number, options?: RowOptions): Row[];
  target(input: string): Target;
  label(row: Row): string;
  /** The tool a row opens, or that has its job or answer; undefined for an action, which is on the page. */
  toolOf(row: Row): string | undefined;
  /** The name of a tool in the browser's language. */
  toolName(id: string): string;
}

const NO_HABITS: Habits = { recent: [], favorites: [] };
/** A name typed by the build of a row (rowContent), never by a person. */
const CHOSEN = /^(action|job|tool):(\S+)(?:\s([\s\S]*))?$/;

/** What `onInputEntered` receives for a row: a fixed id, so choosing a row never goes through the rules for typed text. */
export function rowContent(row: Row): string {
  // Only a name for the row: the answer is always what Enter does, so the address bar never lists it below that.
  if (row.kind === "answer") return "answer";
  if (row.kind === "action") return `action:${row.action.id}`;
  if (row.kind === "job") return `job:${row.job.id}`;
  return row.text === "" ? row.tool.id : `tool:${row.tool.id} ${row.text}`;
}

function chosen(input: string): Row | undefined {
  const [, kind, id, text = ""] = CHOSEN.exec(input) ?? [];
  if (kind === "tool") {
    const tool = findTool(id);
    return tool && { kind, tool, text };
  }
  if (text !== "") return undefined;
  if (kind === "action") {
    const action = findAction(id);
    return action && { kind, action };
  }
  if (kind !== "job") return undefined;
  const job = JOBS.find((j) => j.id === id);
  return job && { kind, job };
}

/** Morph's page for a job: the tool and its tab, both fixed names. Nothing that was typed. */
export const jobAddress = (origin: string, job: Job): string => `${origin}${jobUrl(job)}`;

/** Longer or pasted text is content to hand over, not a search. */
const isSearch = (query: string): boolean => query.length <= MAX_QUERY && !/[\n\r\u2028\u2029]/.test(query);

/** Everything but letters, digits, spaces and ordinary punctuation. */
const SYMBOL = /[^\p{L}\p{M}\p{N}\s.,;:!?'’‘ʼ"“”„«»()\-–—…/]/u;

/**
 * Whether the text after a tool's name is content whatever its words are: the search drops symbols, so "html <a></a>" or
 * "hex #" would open a job and lose them. "c#" is a word that the search knows. A text without any word is content too.
 */
const isContent = (text: string): boolean =>
  SYMBOL.test(text.replace(/(?<![\p{L}\p{N}])c ?#/giu, "c")) || !/[\p{L}\p{N}]/u.test(text);

/** The website's texts in the browser's language, put there by the build (search-words.mjs). Without them: English. */
function wordsFrom(message: string): Map<string, string> {
  try {
    return new Map(Object.entries(JSON.parse(message) as Record<string, string>));
  } catch {
    return new Map();
  }
}

/** `t` is chrome.i18n: the names and search words of the actions, and the website's texts. */
export function createFinder(t: (key: string) => string): Finder {
  const texts = wordsFrom(t("searchWords"));
  const index: SearchIndex = buildIndex((text) => texts.get(text) ?? text);
  const answerTo = createUnitAnswers(t);
  const toolRow = (tool: Tool, text = ""): Row => ({ kind: "tool", tool, text });

  function rows(
    query: string,
    limit: number,
    { recent = [], withText = false, webPage = true }: RowOptions = {},
  ): Row[] {
    const q = query.trim();
    if (q === "") return [];
    const list: Row[] = [];
    if (isSearch(q)) {
      const answer = answerTo(q);
      // Nothing else is meant. The converter's own row stays: the address bar shows the answer as its first row only
      // when another row follows.
      const converter = findTool(UNITS_PAGE);
      if (answer !== undefined && converter !== undefined)
        return [{ kind: "answer", answer } as const, toolRow(converter)].slice(0, limit);
      const named = rankTools(q, TOOLS);
      const found = find(index, q, { recent, favorites: [] });
      const tools = found.tools.map((tool) => findTool(tool.id)).filter((tool) => tool !== undefined);
      // An exact id or alias stays first; the short aliases of tools.json ("b64") are not all known to the website.
      list.push(
        ...named.slice(0, 1).flatMap((x) => (scoreTool(x, q.toLowerCase()) >= NAMES_EXACTLY ? [toolRow(x)] : [])),
      );
      const actions = findActions(q, index.filler, t).filter((action) => webPage || action.id !== "qr-page");
      list.push(...actions.map((action): Row => ({ kind: "action", action })));
      list.push(...found.jobs.map((job): Row => ({ kind: "job", job })));
      list.push(...[...tools, ...named].map((tool) => toolRow(tool)));
    }
    const enter = target(q);
    // Not when all words fit a job, an action or a tool: "pdf" in "merge pdf" is no text to hand over.
    if (withText && /\s/.test(q) && (enter.kind === "text" || (enter.kind === "tool" && enter.text !== ""))) {
      const { tool, text } = parseInput(q, TOOLS);
      const word = /^\S+/.exec(q)?.[0] ?? "";
      const byFirstWord = rankTools(word, TOOLS);
      // Only a tool that the first word names takes the text after it, unless there is nothing else to offer.
      const fit = byFirstWord.filter((x) => scoreTool(x, word.toLowerCase()) >= NAMES_EXACTLY);
      if (tool !== undefined || list.length === 0)
        list.push(...(tool ? fit : byFirstWord).map((x) => toolRow(x, text)));
    }
    return [...new Map(list.map((row) => [rowContent(row), row])).values()].slice(0, limit);
  }

  /**
   * The first rule that fits (docs/design/2026-12-29-extension-search.md, "Enter in the address bar"). An amount with a
   * unit comes before them: the one short name that starts with a digit, "2fa", has no unit.
   */
  function target(input: string): Target {
    const q = input.trim();
    const row = chosen(input.trimStart());
    if (row) return row;
    const answer = isSearch(q) ? answerTo(q) : undefined;
    if (answer !== undefined) return { kind: "answer", answer };
    const { tool: named, text } = parseInput(input, TOOLS);
    if (named !== undefined && (text === "" || isContent(text))) return toolRow(named, text);
    const search = isSearch(q);
    const [action] = search ? findActions(q, index.filler, t) : [];
    if (action !== undefined) return { kind: "action", action };
    const { jobs, tools } = search ? find(index, q, NO_HABITS) : { jobs: [], tools: [] };
    const words = queryWords(q, index.filler).filter((word) => !index.filler.has(word));
    const job = words.length === 1 ? jobOfWord(q, jobs) : jobs.slice(0, 1).find((x) => fitsFully(index, q, x));
    if (job !== undefined) return { kind: "job", job };
    const [best] = tools;
    const tool = best !== undefined && words.length >= 2 && fitsFully(index, q, best) ? findTool(best.id) : undefined;
    if (tool !== undefined) return toolRow(tool);
    return named !== undefined ? toolRow(named, text) : { kind: "text", text: q };
  }

  /**
   * The job that a single word means: the only one it fits, or the only one that has it in its label or its `must`
   * words. "unzip" and "sign" name a job; "picture" and "page" are in the labels of several, so they name none.
   */
  function jobOfWord(word: string, found: readonly Job[]): Job | undefined {
    const fitting = index.jobs.filter((entry) => fitsFully(index, word, entry.job));
    const strong = fitting.filter(({ places, must }) => everyWordFits(word, index.filler, [...places[0], ...must]));
    const [only] = [fitting, strong].find((entries) => entries.length === 1) ?? [];
    return found.find((job) => job === only?.job);
  }

  const toolName = (id: string) => index.t(findTool(id)?.name ?? id);
  const toolOf = (row: Row) => {
    if (row.kind === "action") return undefined;
    if (row.kind === "answer") return UNITS_PAGE;
    return row.kind === "job" ? row.job.tool : row.tool.id;
  };
  const label = (row: Row) => {
    if (row.kind === "answer") return row.answer.text;
    if (row.kind === "action") return t(row.action.title);
    return row.kind === "job" ? index.t(row.job.label) : toolName(row.tool.id);
  };
  return { rows, target, label, toolOf, toolName };
}
