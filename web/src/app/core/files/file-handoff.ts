import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Entered, enterTool } from '../handoff/enter-tool';
import { Intake } from '../handoff/intake';
import { TOOLS } from '../tools/tool-registry';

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
const MAX_AGE_MS = 10_000;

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

interface Pending { tool: string; files: File[]; at: number; mode?: string }

/**
 * Holds files dropped on the home page or opened from the installed app while the person picks a tool,
 * then hands them to that tool. Files stay in this tab's memory only: not stored, not sent anywhere, and
 * forgotten a few seconds after the hand-over or when the page is left.
 */
@Injectable({ providedIn: 'root' })
export class FileHandoff {
  private readonly router = inject(Router);
  /** What the "Open with" page shows. */
  readonly held = signal<readonly File[]>([]);
  private readonly intake = inject(Intake);
  private pending: Pending | null = null;

  hold(files: readonly File[]) {
    if (files.length) this.intake.used.set(true);
    this.held.set(files);
  }

  clear() {
    this.held.set([]);
    this.pending = null;
  }

  /** Shows what can be done with these files. They are forgotten when the page that is open does not let go (unsaved changes). */
  choose(files: readonly File[]): Promise<boolean> {
    this.hold(files);
    // Already there: the page shows the new files, and the router would answer "no" to going nowhere.
    if (this.onOpenPage()) return Promise.resolve(true);
    const refused = () => { this.forget(files); return false; };
    return this.router.navigate(['/open']).then((ok) => (ok === false ? refused() : true), refused);
  }

  private onOpenPage(): boolean {
    return /^\/open(?:[?#]|$)/.test(this.router.url);
  }

  /** After a move that did not happen: these files go, unless newer ones took their place or the Open page still shows them. */
  private forget(files: readonly File[]) {
    if (this.held() === files && !this.onOpenPage()) this.held.set([]);
  }

  /**
   * Moves to the tool and offers it the held files. `mode` is a tab or setting name that the tool compares with its own list.
   * A tool that is already open starts again with them; when it has unsaved changes and the person stays, the files are forgotten.
   * `by`: see `isReentry`.
   */
  send(tool: string, mode?: string, replace = false, by?: object): boolean {
    const files = this.held();
    if (files.length === 0) return false;
    void this.deliver(files, tool, mode, replace, by);
    return true;
  }

  /** Like `send`, for a sender that keeps the files itself: says how it ended. When the tool did not open, or `signal` cancels it, only this hand-over is forgotten. */
  deliver(files: readonly File[], tool: string, mode?: string, replace = false, by?: object, signal?: AbortSignal): Promise<Entered> {
    this.intake.used.set(true);
    // The clock starts once the tool's page has opened: its code may take a while to load the first time, and it may ask something first.
    const mine: Pending = (this.pending = { tool, files: [...files], at: Infinity, mode });
    const drop = () => { if (this.pending === mine) this.pending = null; this.forget(files); };
    signal?.addEventListener('abort', drop, { once: true });
    return enterTool(this.router, tool, replace, by, signal).then((ok) => { if (ok) mine.at = Date.now(); else drop(); return ok ? 'opened' : 'stayed'; }, () => { drop(); return signal?.aborted ? 'stayed' : 'failed'; });
  }

  /** The files waiting for this tool, if any. Returns them once. */
  take(tool: string, now = Date.now()): File[] | null {
    return this.takeWithMode(tool, now)?.files ?? null;
  }

  /** Like `take`, with the tool-specific setting the sender asked for (for example OCR in the image toolkit). */
  takeWithMode(tool: string, now = Date.now()): { files: File[]; mode?: string } | null {
    const p = this.pending;
    if (!p || p.tool !== tool) return null;
    this.pending = null;
    this.held.set([]);
    return now - p.at > MAX_AGE_MS ? null : { files: p.files, mode: p.mode };
  }
}

/** Opens files given to the installed app by the system ("Open with Morph"). Does nothing where the API is missing. */
export function listenForLaunchFiles(files: FileHandoff, win: Window = window) {
  interface Handle { getFile(): Promise<File> }
  const lq = (win as unknown as { launchQueue?: { setConsumer(f: (p: { files?: Handle[] }) => void): void } }).launchQueue;
  if (!lq) return;
  lq.setConsumer(async (params) => {
    if (!params.files?.length) return;
    try {
      await files.choose(await Promise.all(params.files.map((h) => h.getFile())));
    } catch {
      // The file could not be read; leave the app where it is.
    }
  });
}
