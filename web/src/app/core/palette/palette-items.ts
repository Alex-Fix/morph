import { Vocabulary, correct } from '../search/correct';
import { Job } from '../search/jobs';
import { queryWords, rankAll, split } from '../search/match';
import { Habits, SearchIndex, Translate, boost, find, jobUrl, wordsOf } from '../search/search';
import { TOOLS, ToolInfo } from '../tools/tool-registry';

export interface PaletteItem {
  id: string;
  kind: 'Job' | 'Tool' | 'Page' | 'Action';
  label: string;
  hint: string;
  /** Router link for jobs, tools and pages. */
  url?: string;
  /** Extra words that should find this page or action. */
  keywords: string;
  action?: 'theme-auto' | 'theme-light' | 'theme-dark' | 'theme-midnight' | 'theme-paper' | 'theme-forest' | 'tour' | 'menu';
}

const PAGES: readonly PaletteItem[] = [
  { id: 'page:home', kind: 'Page', label: 'All tools', hint: 'Home', url: '/', keywords: 'home start tools' },
  { id: 'page:guide', kind: 'Page', label: 'Guide', hint: 'How to use Morph', url: '/guide', keywords: 'help how to tour tutorial shortcuts' },
  { id: 'page:offline', kind: 'Page', label: 'Offline use', hint: 'Work without a connection', url: '/offline', keywords: 'offline install pwa cache storage download' },
  { id: 'page:shortcuts', kind: 'Page', label: 'Keyboard shortcuts', hint: 'Every shortcut in Morph', url: '/shortcuts', keywords: 'keys keyboard hotkeys ctrl' },
  { id: 'page:feedback', kind: 'Page', label: 'Feedback', hint: 'Tell us what to improve', url: '/feedback', keywords: 'contact bug idea report' },
  { id: 'page:privacy', kind: 'Page', label: 'Privacy', hint: 'What is and is not shared', url: '/privacy', keywords: 'data statistics tracking' },
  { id: 'page:licences', kind: 'Page', label: 'Licences', hint: 'Software made by others', url: '/licences', keywords: 'license open source gpl ffmpeg notices credits' },
];

const ACTIONS: readonly PaletteItem[] = [
  { id: 'act:tour', kind: 'Action', label: 'Start the tour', hint: 'A 2-minute walk through Morph', keywords: 'guide help welcome', action: 'tour' },
  { id: 'act:t-auto', kind: 'Action', label: 'Theme: Auto', hint: 'Follow the device setting', keywords: 'appearance color system', action: 'theme-auto' },
  { id: 'act:t-light', kind: 'Action', label: 'Theme: Light', hint: 'Appearance', keywords: 'appearance color white', action: 'theme-light' },
  { id: 'act:t-dark', kind: 'Action', label: 'Theme: Dark', hint: 'Appearance', keywords: 'appearance color night black', action: 'theme-dark' },
  { id: 'act:t-midnight', kind: 'Action', label: 'Theme: Midnight', hint: 'Appearance', keywords: 'appearance color night purple', action: 'theme-midnight' },
  { id: 'act:t-paper', kind: 'Action', label: 'Theme: Paper', hint: 'Appearance', keywords: 'appearance color sepia warm', action: 'theme-paper' },
  { id: 'act:t-forest', kind: 'Action', label: 'Theme: Forest', hint: 'Appearance', keywords: 'appearance color green', action: 'theme-forest' },
];

/** Every ready tool, the pages, and the actions. */
export function allItems(t: Translate = (x) => x): PaletteItem[] {
  const other = [...PAGES, ...ACTIONS].map((i) => ({ ...i, label: t(i.label), hint: t(i.hint) }));
  return [...TOOLS.filter((x) => x.ready).map((x) => toolItem(t, x)), ...other];
}

const toolItem = (t: Translate, x: ToolInfo): PaletteItem => ({ id: `tool:${x.id}`, kind: 'Tool', label: t(x.name), hint: t(x.group), url: `/${x.id}`, keywords: '' });
const jobItem = (t: Translate, j: Job): PaletteItem => ({ id: `job:${j.id}`, kind: 'Job', label: t(j.label), hint: t(TOOLS.find((x) => x.id === j.tool)!.name), url: jobUrl(j), keywords: '' });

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

/**
 * Picks and orders items for a query. With no query: recent tools first, then favorites, then pages.
 * With a query: the same jobs and tools as the home page and the menu, then pages and actions.
 */
export function search(index: SearchIndex, query: string, habits: Habits): PaletteItem[] {
  if (!query.trim()) {
    const rank = (it: PaletteItem) => (it.kind === 'Tool' ? boost(it.id.slice(5), habits) * 10 + 1 : it.kind === 'Page' ? 5 : 0);
    return allItems(index.t).filter((it) => it.kind !== 'Action' || it.id === 'act:tour').sort((a, b) => rank(b) - rank(a)).slice(0, MAX_RESULTS);
  }
  const { jobs, tools } = find(index, query, habits);
  return [...jobs.map((j) => jobItem(index.t, j)), ...tools.filter((x) => x.ready).map((x) => toolItem(index.t, x)), ...others(index, query)].slice(0, MAX_RESULTS);
}
