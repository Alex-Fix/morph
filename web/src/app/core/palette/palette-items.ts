import { Target, rowName } from '../extension/tool-map';
import { FileAction, fileActions } from '../files/file-actions';
import { Vocabulary, correct } from '../search/correct';
import { fold, queryWords, rankAll, split } from '../search/match';
import { Habits, SearchIndex, Translate, find, jobUrl, wordsOf } from '../search/search';
import { JOBS, Job } from '../search/jobs';
import { TOOLS, ToolInfo } from '../tools/tool-registry';
import type { UnitAnswer } from '../units/unit-answers';

export interface PaletteItem {
  id: string;
  kind: 'Answer' | 'Job' | 'Tool' | 'Page' | 'Action';
  /** The heading it stands under (English, the i18n key). */
  group: 'Answer' | 'Recently used' | 'Favorites' | 'Go straight to' | 'Tools' | 'Pages' | 'Actions' | 'What do you want to do with it?' | 'Open it in';
  label: string;
  hint: string;
  /** The icon: a few letters on a color, as on the home page. */
  glyph: string;
  color: string;
  /** Router link for jobs, tools and pages. */
  url?: string;
  /** Extra words that should find this page or action. */
  keywords: string;
  /** The unit converter opens filled in with this, in memory. */
  answer?: UnitAnswer;
  action?: 'theme-auto' | 'theme-light' | 'theme-dark' | 'theme-midnight' | 'theme-paper' | 'theme-forest' | 'tour' | 'open-file';
  /** The tool that gets the file or text the window holds, instead of an address. */
  take?: Pick<FileAction, 'tool' | 'mode' | 'job' | 'text'>;
}

/** Pages and actions have no color of their own. */
const GRAY = '#636366';
type Plain = Omit<PaletteItem, 'group' | 'color'>;
const plain = (i: Plain): PaletteItem => ({ ...i, group: i.kind === 'Page' ? 'Pages' : 'Actions', color: GRAY });

const PAGES: readonly PaletteItem[] = ([
  { id: 'page:home', glyph: '⌂', kind: 'Page', label: 'All tools', hint: 'Home', url: '/', keywords: 'home start tools' },
  { id: 'page:guide', glyph: '?', kind: 'Page', label: 'Guide', hint: 'How to use Morph', url: '/guide', keywords: 'help how to tour tutorial shortcuts' },
  { id: 'page:offline', glyph: '↓', kind: 'Page', label: 'Offline use', hint: 'Work without a connection', url: '/offline', keywords: 'offline install pwa cache storage download' },
  { id: 'page:shortcuts', glyph: 'K', kind: 'Page', label: 'Keyboard shortcuts', hint: 'Every shortcut in Morph', url: '/shortcuts', keywords: 'keys keyboard hotkeys ctrl' },
  { id: 'page:feedback', glyph: '✎', kind: 'Page', label: 'Feedback', hint: 'Tell us what to improve', url: '/feedback', keywords: 'contact bug idea report' },
  { id: 'page:privacy', glyph: '✓', kind: 'Page', label: 'Privacy', hint: 'What is and is not shared', url: '/privacy', keywords: 'data statistics tracking' },
  { id: 'page:licences', glyph: '§', kind: 'Page', label: 'Licences', hint: 'Software made by others', url: '/licences', keywords: 'license open source gpl ffmpeg notices credits' },
] as const satisfies readonly Plain[]).map(plain);

const ACTIONS: readonly PaletteItem[] = ([
  { id: 'act:open-file', glyph: '+', kind: 'Action', label: 'Open a file', hint: '', keywords: 'choose pick browse upload document', action: 'open-file' },
  { id: 'act:tour', glyph: '?', kind: 'Action', label: 'Start the tour', hint: 'A 2-minute walk through Morph', keywords: 'guide help welcome', action: 'tour' },
  { id: 'act:t-auto', glyph: '◐', kind: 'Action', label: 'Theme: Auto', hint: 'Follow the device setting', keywords: 'appearance color system', action: 'theme-auto' },
  { id: 'act:t-light', glyph: '◐', kind: 'Action', label: 'Theme: Light', hint: 'Appearance', keywords: 'appearance color white', action: 'theme-light' },
  { id: 'act:t-dark', glyph: '◐', kind: 'Action', label: 'Theme: Dark', hint: 'Appearance', keywords: 'appearance color night black', action: 'theme-dark' },
  { id: 'act:t-midnight', glyph: '◐', kind: 'Action', label: 'Theme: Midnight', hint: 'Appearance', keywords: 'appearance color night purple', action: 'theme-midnight' },
  { id: 'act:t-paper', glyph: '◐', kind: 'Action', label: 'Theme: Paper', hint: 'Appearance', keywords: 'appearance color sepia warm', action: 'theme-paper' },
  { id: 'act:t-forest', glyph: '◐', kind: 'Action', label: 'Theme: Forest', hint: 'Appearance', keywords: 'appearance color green', action: 'theme-forest' },
] as const satisfies readonly Plain[]).map(plain);

/** Every ready tool, the pages, and the actions. */
export function allItems(t: Translate = (x) => x): PaletteItem[] {
  const other = [...PAGES, ...ACTIONS].map((i) => ({ ...i, label: t(i.label), hint: t(i.hint) }));
  return [...TOOLS.filter((x) => x.ready).map((x) => toolItem(t, x)), ...other];
}

const toolItem = (t: Translate, x: ToolInfo): PaletteItem => ({ id: `tool:${x.id}`, kind: 'Tool', group: 'Tools', label: t(x.name), hint: t(x.group), glyph: x.glyph, color: x.color, url: `/${x.id}`, keywords: '' });
const jobItem = (t: Translate, j: Job): PaletteItem => {
  const tool = TOOLS.find((x) => x.id === j.tool)!;
  return { id: `job:${j.id}`, kind: 'Job', group: 'Go straight to', label: t(j.label), hint: t(tool.name), glyph: tool.glyph, color: tool.color, url: jobUrl(j), keywords: '' };
};

/** The answer to "10 km in miles": the first row. */
export function answerItem(t: Translate, answer: UnitAnswer): PaletteItem {
  const converter = toolItem(t, TOOLS.find((x) => x.id === 'utils')!);
  return { ...converter, id: 'answer', kind: 'Answer', group: 'Answer', label: answer.text, hint: converter.label, url: undefined, answer };
}

/** What can be done with files that were dropped, pasted or chosen here, best first. The same actions as on /open. */
export function fileItems(t: Translate, files: readonly { name: string; type: string; size?: number }[]): PaletteItem[] {
  return fileActions(files).map((a) => {
    const tool = TOOLS.find((x) => x.id === a.tool)!;
    const label = t(a.label), name = t(tool.name);
    return { id: `file:${a.id}`, kind: a.job ? 'Job' : 'Tool', group: 'What do you want to do with it?', label, hint: label === name ? '' : name, glyph: a.glyph ?? tool.glyph, color: tool.color, keywords: '', take: a };
  });
}

/** The tools for pasted text, in the order given. */
export function textItems(t: Translate, targets: readonly Target[]): PaletteItem[] {
  return targets.map((x) => {
    const tool = TOOLS.find((y) => y.id === x.tool)!;
    return { id: `text:${x.tool}`, kind: 'Tool', group: 'Open it in', label: t(rowName(x)), hint: t(tool.group), glyph: tool.glyph, color: tool.color, keywords: '', take: { ...x, text: true } };
  });
}

/** Pages and actions that fit the words, by the same matcher. */
function others(index: SearchIndex, query: string): PaletteItem[] {
  const entries = [...PAGES, ...ACTIONS].map((item) => ({ item, places: [wordsOf(index.t, item.label), [], [split(item.keywords)], []] as const }));
  return rankAll(queryWords(query, index.filler), entries).map((h) => ({ ...h.item.item, label: index.t(h.item.item.label), hint: index.t(h.item.item.hint) }));
}

/** The texts that pages and actions are found by, for the list of known words: without them "theme" would be taken for a mistake. */
export const pageTexts = (t: Translate): string[] => [...PAGES, ...ACTIONS].flatMap((i) => [i.label, t(i.label), i.keywords]);

/**
 * The query without its typing mistakes. Null when the query finds something as it is (a job, tool, page or action), or when the
 * closest known words find nothing either.
 */
export function closestQuery(index: SearchIndex, known: () => Vocabulary, query: string): string | null {
  const finds = (q: string) => search(index, q, { recent: [], favorites: [] }).length > 0;
  if (!query.trim() || finds(query)) return null;
  for (const exact of [false, true]) {
    const better = correct(query, known(), exact);
    if (better !== null && finds(better)) return better;
  }
  return null;
}

export const MAX_RESULTS = 12;

/** In an empty box: rows under "Recently used", how many of them are actions, and rows under "Favorites". */
const RECENT_ROWS = 6;
const RECENT_JOBS = 3;
const FAVORITE_ROWS = 4;

/** Before anything is typed: recent actions and tools, favorites, "Open a file" and the pages. */
function start(t: Translate, habits: PaletteHabits): PaletteItem[] {
  const jobs = (habits.actions ?? []).map((id) => JOBS.find((j) => j.id === id)).filter((j): j is Job => !!j).slice(0, RECENT_JOBS);
  const toolsOf = (ids: readonly string[]) => ids.map((id) => TOOLS.find((x) => x.id === id)).filter((x): x is ToolInfo => !!x?.ready);
  // A tool that stands there with an action already needs no row of its own.
  const recent = toolsOf(habits.recent).filter((x) => !jobs.some((j) => j.tool === x.id)).slice(0, RECENT_ROWS - jobs.length);
  const favorites = toolsOf(habits.favorites).filter((x) => !recent.includes(x)).slice(0, FAVORITE_ROWS);
  return [
    ...[...jobs.map((j) => jobItem(t, j)), ...recent.map((x) => toolItem(t, x))].map((i) => ({ ...i, group: 'Recently used' as const })),
    ...favorites.map((x) => ({ ...toolItem(t, x), group: 'Favorites' as const })),
    ...allItems(t).filter((i) => i.action === 'open-file'),
    ...allItems(t).filter((i) => i.kind === 'Page'),
  ];
}

export interface PaletteHabits extends Habits { /** Ids of recent jobs. */ actions?: readonly string[] }

/**
 * Picks and orders items for a query, each group in one piece.
 * With a query: the same jobs and tools as the home page and the menu, then pages, then actions. A page or action typed by its whole name goes first.
 */
export function search(index: SearchIndex, query: string, habits: PaletteHabits): PaletteItem[] {
  if (!query.trim()) return start(index.t, habits);
  const { jobs, tools } = find(index, query, habits);
  const rest = others(index, query);
  // The whole name of a page or action was typed ("open a file"): it comes first, with its group.
  const named = rest.find((i) => fold(i.label).trim() === fold(query).trim());
  const lead = named ? [named, ...rest.filter((i) => i !== named && i.kind === named.kind)] : [];
  return [
    ...lead,
    ...jobs.map((j) => jobItem(index.t, j)),
    ...tools.filter((x) => x.ready).map((x) => toolItem(index.t, x)),
    ...rest.filter((i) => i.kind === 'Page' && !lead.includes(i)),
    ...rest.filter((i) => i.kind === 'Action' && !lead.includes(i)),
  ].slice(0, MAX_RESULTS);
}
