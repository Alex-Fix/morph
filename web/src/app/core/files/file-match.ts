import { TOOLS } from '../tools/tool-registry';

/**
 * Which tools can open a file. Pure, without Angular: the browser extension's popup uses it as well (docs/design/2026-12-29-extension-popup-paste.md).
 */

/** A tool that can open a file, and what kind of file. `text` files go over as text (see Handoff), the rest as the file itself. */
interface Rule { tool: string; exts: readonly string[]; mime?: RegExp; text?: boolean }

const RULES: readonly Rule[] = [
  { tool: 'csv', exts: ['csv', 'tsv'], mime: /^text\/(csv|tab-separated-values)$/ },
  { tool: 'docs', exts: ['docx'] },
  { tool: 'json', exts: ['json'], mime: /^application\/json$/, text: true },
  { tool: 'types', exts: ['json'], mime: /^application\/json$/, text: true },
  { tool: 'yaml', exts: ['json', 'yaml', 'yml'], text: true },
  { tool: 'query', exts: ['json'], mime: /^application\/json$/, text: true },
  { tool: 'data', exts: ['json', 'yaml', 'yml', 'toml', 'xml', 'csv'], text: true },
  { tool: 'format', exts: ['json', 'html', 'htm', 'css', 'sql'], text: true },
  { tool: 'text', exts: ['txt', 'md', 'markdown', 'json', 'yaml', 'yml', 'csv', 'log'], mime: /^text\/plain$/, text: true },
  { tool: 'pdf', exts: ['pdf'], mime: /^application\/pdf$/ },
  { tool: 'image', exts: ['png', 'jpg', 'jpeg', 'webp'], mime: /^image\/(png|jpeg|webp)$/ },
  { tool: 'photo', exts: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif'], mime: /^image\// },
  { tool: 'datauri', exts: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'avif', 'svg'], mime: /^image\/(png|jpeg|webp|gif|bmp|x-icon|vnd\.microsoft\.icon|avif|svg\+xml)$/ },
  { tool: 'subtitles', exts: ['srt', 'vtt', 'ass', 'ssa'], mime: /^text\/vtt$/ },
  { tool: 'archive', exts: ['zip', 'tar', 'tgz', 'gz'], mime: /^application\/(zip|x-zip-compressed|x-tar|gzip|x-gzip)$/ },
  { tool: 'python', exts: ['py'], mime: /^text\/(x-python|x-script\.python)$/, text: true },
  { tool: 'javascript', exts: ['js', 'mjs'], mime: /^(text|application)\/javascript$/, text: true },
  { tool: 'csharp', exts: ['cs', 'csx'], mime: /^text\/x-csharp$/, text: true },
  { tool: 'sqlite', exts: ['db', 'sqlite', 'sqlite3', 'db3'], mime: /^application\/(vnd\.sqlite3|x-sqlite3)$/ },
  { tool: 'sheet', exts: ['xlsx', 'xlsm', 'ods'], mime: /^application\/(vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.ms-excel\.sheet\.macroenabled\.12|vnd\.oasis\.opendocument\.spreadsheet)$/ },
  { tool: 'bgremove', exts: ['png', 'jpg', 'jpeg', 'webp'], mime: /^image\/(png|jpeg|webp)$/ },
  { tool: 'svg', exts: ['svg'], mime: /^image\/svg\+xml$/ },
  { tool: 'video', exts: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'gif'], mime: /^video\// },
  { tool: 'audio', exts: ['mp3', 'm4a', 'ogg', 'opus', 'flac', 'wav', 'mp4', 'webm', 'mkv', 'mov'], mime: /^(audio|video)\// },
];

export interface FileMatch { tool: string; text: boolean }

/** Tools that take the text of a file, not the file. */
export const TEXT_FILE_TOOLS: ReadonlySet<string> = new Set(RULES.filter((r) => r.text).map((r) => r.tool));

export const MAX_TEXT_FILE = 2_000_000;

const extOf = (name: string) => (/\.([^.\\/]+)$/.exec(name)?.[1] ?? '').toLowerCase();

/** The tools that can open this file, best first. Only ready tools are returned, and each tool once. */
export function matchTools(file: { name: string; type: string; size?: number }): FileMatch[] {
  const ready = new Set(TOOLS.filter((t) => t.ready).map((t) => t.id));
  const ext = extOf(file.name);
  const out: FileMatch[] = [];
  for (const r of RULES) {
    if (!ready.has(r.tool) || out.some((m) => m.tool === r.tool)) continue;
    if (!(r.exts.includes(ext) || (r.mime?.test(file.type) ?? false))) continue;
    if (r.text && (file.size ?? 0) > MAX_TEXT_FILE) continue;
    out.push({ tool: r.tool, text: !!r.text });
  }
  return out;
}
