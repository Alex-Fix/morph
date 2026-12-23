import { TOOLS } from '../tools/tool-registry';

export interface PaletteItem {
  id: string;
  kind: 'Tool' | 'Page' | 'Action';
  label: string;
  hint: string;
  /** Router link for tools and pages. */
  url?: string;
  /** Extra words that should find this item. */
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

/** Words people type that the tool's name and description do not contain. */
export const ALIASES: Record<string, string> = {
  text: 'regex regexp glob diff compare unicode slug lorem ipsum test data word count readability',
  json: 'prettify minify validate format',
  time: 'cron unix timestamp epoch timezone',
  hash: 'sha md5 base64 jwt token',
  encode: 'url html entity unicode hex escape',
  types: 'typescript interface struct class schema',
  format: 'sql xml diff beautify',
  ids: 'uuid ulid guid',
  qr: 'barcode',
  image: 'png jpg jpeg webp heic convert',
  photo: 'resize compress exif ocr text recognition image to text',
  video: 'mp4 webm mov ffmpeg',
  audio: 'mp3 wav ogg ffmpeg transcribe transcription speech to text subtitles srt vtt whisper stt dictation',
  markdown: 'md editor html',
  utils: 'units calculator percent',
  query: 'jq jsonpath filter extract select',
  curl: 'http request fetch axios python go httpie postman api',
  datauri: 'base64 inline image embed css html',
  openapi: 'swagger api spec endpoints rest yaml',
  yaml: 'yml convert config kubernetes',
  data: 'toml xml csv json yaml convert transform',
  color: 'hex rgb hsl oklch contrast wcag accessibility palette',
  crypto: 'certificate csr x509 pem checksum encrypt password aes public key ssl tls totp 2fa otp authenticator one-time code mfa hotp otpauth',
  csv: 'excel spreadsheet table sort',
  pdf: 'sign signature redact black out compress shrink fill form form acroform fill pdf form flatten merge split pages combine extract pdf to text pdf to image pdf to png pdf to jpg extract text ocr convert images',
  svg: 'vector optimize compress icon',
  imgedit: 'crop rotate flip favicon icon compare',
  gen: 'jwt mock fake data cron builder',
  topdf: 'print markdown text document',
  docs: 'word docx html convert',
  batch: 'zip many bulk images',
  sheet: 'excel xlsx ods xls openoffice libreoffice calc workbook worksheet csv json convert table',
  subtitles: 'srt vtt ass ssa captions subs subtitle convert sync shift timing webvtt',
  bgremove: 'remove background cutout cut out transparent bg remover background eraser png transparent photo subject isolate',
  sqlite: 'sqlite3 db database sql editor query tables rows schema db3 browse csv import export',
  javascript: 'js javascript ecmascript es2023 node run snippet script code interpreter repl console sandbox playground quickjs mjs wasm',
  python: 'py pyodide run python snippet script code interpreter repl sandbox playground cpython wasm',
  archive: 'zip tar gz tgz gzip unzip extract compress decompress pack unpack',
};

/** Every ready tool, the pages, and the actions. */
export function allItems(t: (text: string) => string = (x) => x): PaletteItem[] {
  const tools: PaletteItem[] = TOOLS.filter((x) => x.ready).map((x) => ({
    id: `tool:${x.id}`, kind: 'Tool', label: t(x.name), hint: t(x.group), url: `/${x.id}`, keywords: `${x.name} ${x.group} ${x.description} ${t(x.description)} ${ALIASES[x.id] ?? ''}`,
  }));
  const other = [...PAGES, ...ACTIONS].map((i) => ({ ...i, label: t(i.label), hint: t(i.hint), keywords: `${i.label} ${i.keywords}` }));
  return [...tools, ...other];
}

function score(item: PaletteItem, q: string): number {
  const label = item.label.toLowerCase();
  if (label === q) return 100;
  if (label.startsWith(q)) return 80;
  if (label.split(/[\s&:,/-]+/).some((w) => w.startsWith(q))) return 60;
  if (label.includes(q)) return 40;
  // Every word of the query must appear somewhere in the label, group or description.
  const hay = `${label} ${item.keywords.toLowerCase()}`;
  return q.split(/\s+/).every((w) => hay.includes(w)) ? 10 : 0;
}

export const MAX_RESULTS = 12;

/**
 * Picks and orders items for a query. With no query: recent tools first, then favorites, then pages.
 * With a query: best match first; among equals, recent and favorite tools first.
 */
export function search(items: readonly PaletteItem[], query: string, recent: readonly string[], favorites: readonly string[]): PaletteItem[] {
  const q = query.trim().toLowerCase();
  const boost = (it: PaletteItem) => {
    const id = it.id.startsWith('tool:') ? it.id.slice(5) : '';
    const r = recent.indexOf(id);
    return (r >= 0 ? 6 - Math.min(r, 5) : 0) + (favorites.includes(id) ? 2 : 0);
  };
  if (!q) {
    const rank = (it: PaletteItem) => (it.kind === 'Tool' ? boost(it) * 10 + 1 : it.kind === 'Page' ? 5 : 0);
    return items.filter((it) => it.kind !== 'Action' || it.id === 'act:tour').map((it, i) => ({ it, i })).sort((a, b) => rank(b.it) - rank(a.it) || a.i - b.i).map((x) => x.it).slice(0, MAX_RESULTS);
  }
  return items
    .map((it, i) => ({ it, i, s: score(it, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s + boost(b.it) - (a.s + boost(a.it)) || a.i - b.i)
    .map((x) => x.it)
    .slice(0, MAX_RESULTS);
}
