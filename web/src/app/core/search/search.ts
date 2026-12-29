import { TOOLS, type ToolInfo } from '../tools/tool-registry';
import { ALIASES } from './aliases';
import { FILLER, JOBS, type Job } from './jobs';
import { type Hit, type Places, type Words, everyWordFits, inOrder, isPlural, matchWord, queryWords, rankAll, split } from './match';
import { tabLabels } from './tabs';

/** At most this many job links are shown. */
export const MAX_JOBS = 3;

export type Translate = (text: string) => string;
interface ToolEntry { tool: ToolInfo; places: Places }
interface JobEntry { job: Job; names: Words; places: Places; must: Words }

/** Everything that can be found, with its words in English and in the language shown. */
export interface SearchIndex {
  t: Translate;
  filler: ReadonlySet<string>;
  tools: readonly ToolEntry[];
  jobs: readonly JobEntry[];
}

export interface Found { jobs: readonly Job[]; tools: readonly ToolInfo[] }

/** What was opened lately and what is starred, to order equal results. */
export interface Habits { recent: readonly string[]; favorites: readonly string[] }

/** English and translated words of the texts; a text without a translation counts once. */
export function wordsOf(t: Translate, ...texts: readonly string[]): Words {
  return texts.flatMap((x) => { const y = t(x); return y === x ? [split(x)] : [split(x), split(y)]; }).filter((w) => w.length);
}

/** The words under a `search:` key; none when the language has no such key (English). */
const hidden = (t: Translate, key: string): string => { const v = t(key); return v === key ? '' : v; };

export function buildIndex(t: Translate = (x) => x): SearchIndex {
  const names = new Map(TOOLS.map((x) => [x.id, wordsOf(t, x.name)] as const));
  return {
    t,
    filler: new Set([...split(FILLER), ...split(hidden(t, 'search:filler'))]),
    tools: TOOLS.map((tool) => ({
      tool,
      places: [names.get(tool.id)!, [], [split(ALIASES[tool.id] ?? ''), split(hidden(t, `search:tool:${tool.id}`)), ...wordsOf(t, ...tabLabels(tool.id))], wordsOf(t, tool.description, tool.group)],
    })),
    jobs: JOBS.map((job) => ({
      job,
      names: names.get(job.tool) ?? [],
      must: (job.must ?? []).map((group, i) => [...split(group), ...(i === 0 ? split(hidden(t, `search:${job.id}:must`)) : [])]),
      // The tool's name counts like the search words: "convert" in "Convert a Word file" must not outweigh the typed order.
      places: [wordsOf(t, job.label), [], [...(names.get(job.tool) ?? []), split(job.words), split(hidden(t, `search:${job.id}`))], []],
    })),
  };
}

/** Every text that `buildIndex` takes words from, for the list of known words. */
export function indexTexts(t: Translate): string[] {
  const both = (x: string) => [x, t(x)];
  return [
    ...JOBS.flatMap((j) => [...both(j.label), j.words, hidden(t, `search:${j.id}`)]),
    ...TOOLS.flatMap((x) => [...both(x.name), ALIASES[x.id] ?? '', hidden(t, `search:tool:${x.id}`), ...tabLabels(x.id).flatMap(both), ...both(x.description), ...both(x.group)]),
    FILLER,
    hidden(t, 'search:filler'),
  ];
}

/** Points for a recent or favorite tool, used only between results that fit equally well. */
export function boost(id: string, h: Habits): number {
  const r = h.recent.indexOf(id);
  return (r >= 0 ? 6 - Math.min(r, 5) : 0) + (h.favorites.includes(id) ? 2 : 0);
}

const startsIn = (word: string, texts: Words) => texts.some((text) => text.some((w) => w.startsWith(word) || isPlural(word, w)));
/** The words a job cannot do without; one or two letters are too few to tell ("jpg to p"). */
const hasMust = (words: readonly string[], must: Words) => must.every((group) => words.some((q) => q.length > 2 && group.some((w) => matchWord(q, w) >= 0)));

function findJobs(index: SearchIndex, words: readonly string[], habits: Habits, exactTool: boolean): JobEntry[] {
  // Someone who types a tool's name ("video", "text to pdf", "convert video") wants that tool, not a job that mentions it,
  // unless the job has the words in a better order ("pdf to text").
  const named = Math.max(0, ...index.tools.flatMap((e) => e.places[0].filter((name) => words.every((w) => startsIn(w, [name]))).map((name) => inOrder(words, name))));
  // Typed order first: "convert excel to csv" and "convert csv to excel" have the same words, and one label may hold the verb by chance.
  const hits = rankAll(words, index.jobs, (e) => boost(e.job.tool, habits), true)
    // At least one word has to be about the job itself: "pdf" alone fits every PDF job.
    .filter((h) => h.match.found.some((w) => !startsIn(w, h.item.names)))
    .filter((h) => h.match.order > named)
    .filter((h) => hasMust(words, h.item.must));
  const best = hits.some((h) => h.match.misses === 0) || exactTool ? hits.filter((h) => h.match.misses === 0) : hits;
  const real = (a: Hit<JobEntry>, b: Hit<JobEntry>) => !a.item.job.gap && a.item.job.tool === b.item.job.tool && a.item.job.mode === b.item.job.mode && a.match.misses <= b.match.misses;
  return best.filter((h) => !h.item.job.gap || !best.some((o) => real(o, h))).map((h) => h.item);
}

/** The one search behind the home page, the menu and Ctrl+K: the same jobs and tools in the same order. Nothing typed gives nothing. */
export function find(index: SearchIndex, query: string, habits: Habits): Found {
  const words = queryWords(query, index.filler);
  if (!words.length) return { jobs: [], tools: [] };
  const hits = rankAll(words, index.tools, (e) => boost(e.tool.id, habits));
  const exact = hits.filter((h) => h.match.misses === 0).map((h) => h.item.tool);
  // Job links stand above the tools, so one with a missing word shows only when nothing has them all.
  const jobs = findJobs(index, words, habits, exact.length > 0).slice(0, MAX_JOBS).map((e) => e.job);
  // Part of a tool's name counts as a last resort, so "rechner" still finds "Einheitenrechner".
  const inside = index.tools.filter((e) => words.every((w) => w.length >= 4 && e.places[0].some((name) => name.some((n) => n.includes(w))))).map((e) => e.tool);
  // The tool of a job link is always listed: tools with all the words first, then these, then the weaker ones.
  const tools = new Set([...exact, ...jobs.map((j) => TOOLS.find((t) => t.id === j.tool)!), ...inside, ...hits.map((h) => h.item.tool)]);
  return { jobs, tools: [...tools] };
}

/** Whether every word of the query fits this job or tool, one that `find` gave for the same query (see `everyWordFits`). */
export function fitsFully(index: SearchIndex, query: string, item: Job | ToolInfo): boolean {
  const entry = index.jobs.find((e) => e.job === item) ?? index.tools.find((e) => e.tool === item);
  return entry !== undefined && everyWordFits(query, index.filler, entry.places.flat());
}

/** Whether two addresses are the same page, whatever their parameters. A job of the tool that is open replaces the history entry, so Back never seems dead. */
export const samePage = (a: string, b: string): boolean => a.split(/[?#]/)[0] === b.split(/[?#]/)[0];

/** The address of a job: the tool, and its tab as a fixed name. Never anything that was typed. */
export function jobUrl(job: Job): string {
  return job.mode === undefined ? `/${job.tool}` : `/${job.tool}?do=${job.mode}`;
}
