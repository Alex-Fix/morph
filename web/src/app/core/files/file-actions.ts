import { TEXT_TARGETS, Target, rowName } from '../extension/tool-map';
import { JOBS } from '../search/jobs';
import { TOOLS } from '../tools/tool-registry';
import { MAX_TEXT_FILE, TEXT_FILE_TOOLS, matchTools } from './file-handoff';

interface FileInfo { name: string; type: string; size?: number }

/** Something that can be done with a file: a tool, its tab, and the words for it. */
export interface FileAction {
  id: string;
  tool: string;
  /** A fixed tab or setting name of the tool, never anything from the file. */
  mode?: string;
  /** The id of the job, which the recent actions remember. */
  job?: string;
  /** English text, the i18n key. */
  label: string;
  /** Letters for the icon, where those of the tool mislead next to the other actions. */
  glyph?: string;
  /** The tool takes the text of the file (see Handoff), not the file. */
  text: boolean;
}

/** A job id, or a tool that has no job for this. `label` where the words of the job do not fit the file. */
type Entry = string | (Target & { label?: string }) | { job: string; label: string };
interface Row { exts: readonly string[]; mime?: RegExp; actions: readonly Entry[]; /** Leaves out tools that take the type but cannot open it. */ only?: true }

const tool = (id: string, mode?: string): Target => ({ tool: id, mode });

/** What a file can be used for, best first. A type that is not here gets the tools of `matchTools`. */
const ROWS: readonly Row[] = [
  { exts: ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac'], mime: /^audio\//, actions: ['audio-notes', 'audio-speech', 'audio-convert', 'audio-trim'] },
  { exts: ['mp4', 'mov', 'webm', 'mkv', 'avi'], mime: /^video\//, actions: ['video-convert', 'video-trim', 'audio-extract', 'audio-speech'] },
  { exts: ['gif'], mime: /^image\/gif$/, actions: [{ job: 'video-convert', label: 'Turn a GIF into an MP4 video' }, tool('datauri')] },
  { exts: ['heic', 'heif'], mime: /^image\/hei[cf]$/, actions: ['gap-heic'] },
  {
    exts: ['png', 'jpg', 'jpeg', 'webp'], mime: /^image\/(png|jpeg|webp)$/,
    actions: ['photo-resize', tool('image'), 'imgedit-crop', 'imgedit-rotate', tool('bgremove'), 'photo-ocr', 'photo-strip', 'photo-pdf', 'imgedit-icons', tool('datauri')],
  },
  { exts: ['svg'], mime: /^image\/svg\+xml$/, actions: [tool('svg'), tool('datauri')], only: true },
  { exts: ['pdf'], mime: /^application\/pdf$/, actions: ['pdf-compress', 'pdf-sign', 'pdf-split', 'pdf-fill', 'pdf-text', 'pdf-organize', 'pdf-arrange', 'pdf-redact', 'pdf-merge'] },
  { exts: ['docx'], actions: ['docs-word-pdf', 'docs-word'] },
  { exts: ['xlsx', 'xlsm', 'ods'], actions: ['sheet-csv'] },
  { exts: ['csv'], mime: /^text\/csv$/, actions: [tool('csv'), 'sheet-excel', tool('data')] },
  { exts: ['tsv'], mime: /^text\/tab-separated-values$/, actions: [tool('csv'), 'sheet-excel'] },
  { exts: ['md', 'markdown'], actions: [tool('text'), tool('topdf', 'markdown')] },
  { exts: ['txt'], actions: [tool('text'), tool('topdf', 'text')] },
  // Systems call these MPEG video by their ending, but nearly all are TypeScript. A real video is over the text limit.
  { exts: ['ts'], actions: [tool('text')] },
  { exts: ['zip', 'tar', 'tgz', 'gz'], actions: ['archive-open'] },
];
const ZIP = 'archive-create';
/** "Convert many images" has the letters ZIP, and the ZIP tool has TAR. Side by side that is the wrong way round. */
const GLYPHS: Readonly<Record<string, string>> = { [ZIP]: 'ZIP', 'tool-batch': 'IMG' };

const extOf = (name: string) => (/\.([^.\\/]+)$/.exec(name)?.[1] ?? '').toLowerCase();
const rowOf = (f: FileInfo): Row | undefined => ROWS.find((r) => r.exts.includes(extOf(f.name))) ?? ROWS.find((r) => r.mime?.test(f.type));

/** The tool takes the text of a file, not the file. */
const asText = (id: string) => id === 'topdf' || TEXT_FILE_TOOLS.has(id);

function action(e: Entry, ext: string): FileAction {
  const job = typeof e === 'string' ? e : 'job' in e ? e.job : undefined;
  const label = typeof e === 'string' ? undefined : e.label;
  if (job !== undefined) {
    const j = JOBS.find((x) => x.id === job)!;
    return { id: j.id, tool: j.tool, mode: j.mode, job: j.id, label: label ?? j.label, glyph: GLYPHS[j.id], text: false };
  }
  const t = e as Target;
  const mode = t.mode ?? (t.tool === 'yaml' && ext === 'json' ? 'json-to-yaml' : asText(t.tool) ? TEXT_TARGETS.find((x) => x.tool === t.tool)?.mode : undefined);
  const id = `tool-${t.tool}`;
  return { id, glyph: GLYPHS[id], tool: t.tool, mode, label: label ?? rowName({ tool: t.tool }), text: asText(t.tool) };
}

const isPdf = (f: FileInfo) => matchTools(f).some((m) => m.tool === 'pdf');
const isPicture = (f: FileInfo) => rowOf(f)?.only !== true && matchTools(f).some((m) => m.tool === 'photo');

function entriesFor(files: readonly FileInfo[]): readonly Entry[] {
  if (files.length > 1) {
    if (files.every(isPdf)) return ['pdf-merge', ZIP];
    if (files.every(isPicture)) return ['photo-pdf', tool('batch'), ...(files.length === 2 ? ['imgedit-compare'] : []), ZIP];
    return [ZIP];
  }
  const row = rowOf(files[0]);
  const listed: readonly Entry[] = row?.actions ?? [];
  const known = new Set(listed.map((e) => action(e, '').tool));
  const rest = row?.only ? [] : matchTools(files[0]).filter((m) => !known.has(m.tool)).map((m) => tool(m.tool));
  return [...listed, ...rest, ...(known.has('archive') || rest.some((r) => r.tool === 'archive') ? [] : [ZIP])];
}

/** What can be done with these files, best first. Only the names, types and sizes are looked at. Never empty for a file: a ZIP takes anything. */
export function fileActions(files: readonly FileInfo[]): FileAction[] {
  if (!files.length) return [];
  const ready = new Set(TOOLS.filter((t) => t.ready).map((t) => t.id));
  return entriesFor(files)
    .map((e) => action(e, extOf(files[0].name)))
    .filter((a) => ready.has(a.tool) && !(a.text && (files[0].size ?? 0) > MAX_TEXT_FILE));
}
