import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { rejectedFileText } from '../../core/files/rejected-file';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService, extensionOf } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { formatBytes } from '../photo/photo';
import { ArchiveJob, ArchiveResult } from './archive-job';
import { DEFAULT_LIMITS, EntryInfo, EntryType, Listing } from './archive-model';
import { downloadName } from './archive-names';
import { ARCHIVE_RUNNER } from './archive-runner';
import { followTab } from '../../core/search/follow-tab';
import { Tab, knownTab } from '../../core/search/tabs';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'archive'>;
type Format = 'zip' | 'tgz';
const TYPE_LABEL: Record<EntryType, string> = { file: 'File', dir: 'Folder', link: 'Link', other: 'Other' };
const KIND_LABEL = { zip: 'ZIP', tar: 'TAR', tgz: 'TAR.GZ', gz: 'GZ' } as const;

/**
 * Open a ZIP, TAR, TAR.GZ or GZ file, list what is in it and unpack single files or everything as a ZIP; or pack dropped
 * files into a ZIP or TAR.GZ. The work runs in a worker on this device; cancelling terminates it.
 */
@Component({
  selector: 'app-archive-page',
  imports: [FileDrop, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './archive-page.html',
  styleUrl: './archive-page.scss',
})
export class ArchivePage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(ARCHIVE_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly fileDrop = viewChild(FileDrop);
  private abort: AbortController | null = null;
  private resultUrl: string | null = null;

  protected readonly bytes = formatBytes;
  protected readonly typeLabel = (t: EntryType) => TYPE_LABEL[t];
  protected readonly kindLabel = (k: Listing['kind']) => KIND_LABEL[k];
  protected readonly mode = signal<Mode>('open');
  protected readonly busy = signal<'list' | 'extract' | 'all' | 'create' | null>(null);
  /** Any job except opening an archive, where a newer choice takes over. */
  protected readonly working = computed(() => this.busy() !== null && this.busy() !== 'list');
  protected readonly error = signal<string | null>(null);
  protected readonly check = new FileCheck();
  /** Why the last chosen archive was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly note = signal<string | null>(null);

  // Open
  protected readonly source = signal<{ file: File; name: string } | null>(null);
  protected readonly listing = signal<Listing | null>(null);
  protected readonly fileCount = computed(() => this.listing()?.entries.filter((e) => e.type === 'file').length ?? 0);
  protected readonly detail = computed(() => {
    const l = this.listing();
    return l ? `${this.kindLabel(l.kind)} · ${this.i18n.t(l.entries.length === 1 ? '{n} entry' : '{n} entries', { n: l.entries.length })} · ${formatBytes(l.totalSize)}` : '';
  });
  protected readonly cleanedCount = computed(() => this.listing()?.entries.filter((e) => e.cleaned).length ?? 0);

  // Create
  protected readonly files = signal<File[]>([]);
  protected readonly format = signal<Format>('zip');
  protected readonly formats: readonly { id: Format; label: string }[] = [{ id: 'zip', label: 'ZIP' }, { id: 'tgz', label: 'TAR.GZ' }];
  protected readonly filesName = computed(() => { const n = this.files().length; return n ? this.i18n.t(n === 1 ? '{n} file' : '{n} files', { n }) : null; });
  protected readonly createTotal = computed(() => this.files().reduce((n, f) => n + f.size, 0));

  /** A finished archive waiting to be downloaded (from "Extract all" or "Create"). */
  protected readonly result = signal<{ url: string; name: string; size: number; files: number; skipped: number } | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.abort) {
        this.abort.abort(); // ends the worker, and with it whatever it kept
        this.holding = false;
      }
      this.dropResult();
      this.release();
    });
    const held = inject(FileHandoff).takeWithMode('archive');
    if (held?.files[0]) {
      const tab = knownTab('archive', held.mode);
      if (tab) this.setMode(tab);
      if (this.mode() === 'create') this.addFiles(held.files);
      else void this.open(held.files[0]);
    }
    followTab('archive', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    if (this.busy()) return;
    if (m !== 'open') this.release();
    this.mode.set(m);
    this.error.set(null);
    this.rejected.set(null);
    this.note.set(null);
    this.dropResult();
  }

  protected setFormat(f: Format) {
    this.format.set(f);
    this.dropResult();
  }

  // ---- open

  protected onArchive(files: File[]) {
    void this.open(firstFile(files, (f) => /\.(zip|tar|tgz|gz)$/i.test(f.name))!);
  }

  /** Opens a file. The archive on screen stays until the new one is there, so a wrong file or Cancel loses nothing. A newer file takes over. */
  private async open(file: File) {
    if (this.working()) return;
    this.stopOpening();
    this.view.start();
    this.mode.set('open');
    this.error.set(null);
    this.rejected.set(null);
    this.note.set(null);
    const problem = file.size === 0 ? 'That file is empty.' : file.size > DEFAULT_LIMITS.maxInput ? 'This archive is larger than 256 MB, which is the most this page opens.' : null;
    if (problem) {
      this.check.cancel();
      this.refuse(file, this.i18n.t(problem));
      return;
    }
    this.holding = true; // from here on the worker may keep the new file, also when this fails half way
    const r = await this.check.check(() => this.run({ op: 'list', file, name: file.name }, 'list', file));
    if (r === OVERTAKEN) return;
    if (r) this.view.cancel(); // the file is only open; a button makes the result
    if (r?.op === 'list') {
      this.dropResult();
      this.source.set({ file, name: file.name });
      this.listing.set(r.listing);
      return;
    }
    this.release(); // whatever the worker kept is not the archive on screen; the next job reads that file again
    const reason = this.error();
    this.error.set(null);
    if (reason) this.refuse(file, reason);
    else this.check.cancel(); // stopped: nothing opened, so nothing is announced
  }

  /** Forgets the file that is still opening. The run that was reading it sees that it is no longer the current one and says nothing. */
  private stopOpening() {
    const old = this.abort;
    this.abort = null;
    this.busy.set(null);
    old?.abort();
  }

  private refuse(file: File, reason: string) {
    this.rejected.set(rejectedFileText(this.i18n, file.name, reason, this.source()?.name));
    this.view.error();
  }

  /** True while the worker keeps an opened archive for single-file downloads. */
  private holding = false;

  /** Lets the worker drop that archive. */
  private release() {
    if (!this.holding) return;
    this.holding = false;
    void this.runner.run({ op: 'release' }).catch(() => undefined);
  }

  protected canExtract(e: EntryInfo): boolean {
    return e.type === 'file' && !e.blocked;
  }

  protected async extract(e: EntryInfo) {
    const s = this.source();
    if (!s || this.busy()) return;
    this.note.set(null);
    const r = await this.run({ op: 'extract', file: s.file, name: s.name, id: e.id }, 'extract', s.file);
    if (r?.op === 'file') { this.holding = true; this.save(r.blob, r.name); }
  }

  protected async extractAll() {
    const s = this.source();
    if (!s || this.busy()) return;
    this.dropResult();
    this.note.set(null);
    const r = await this.run({ op: 'extractAll', file: s.file, name: s.name }, 'extract-all', s.file);
    if (r?.op === 'archive') {
      this.holding = true;
      const stem = s.name.replace(/\.(zip|tar|tgz|gz|tar\.gz)$/i, '') || 'archive';
      this.setResult(r, downloadName(`${stem} (extracted).zip`));
    }
  }

  // ---- create

  protected addFiles(list: File[]) {
    if (this.busy()) return;
    const room = DEFAULT_LIMITS.maxEntries - this.files().length;
    if (room <= 0) return;
    this.dropResult();
    this.error.set(null);
    this.files.update((f) => [...f, ...list.slice(0, room)]);
    this.note.set(list.length > room ? this.i18n.t('Only the first {n} files were added.', { n: DEFAULT_LIMITS.maxEntries }) : null);
  }

  protected remove(i: number) {
    if (this.busy()) return;
    this.dropResult();
    this.files.update((f) => f.filter((_, k) => k !== i));
    this.keepFocus();
  }

  protected clear() {
    if (this.busy()) return;
    this.dropResult();
    this.files.set([]);
    this.note.set(null);
    this.error.set(null);
    this.keepFocus();
  }

  /** The pressed button is gone now, and the focus with it. */
  private keepFocus() {
    afterNextRender(() => {
      if (!this.doc.activeElement || this.doc.activeElement === this.doc.body) this.fileDrop()?.focus();
    }, { injector: this.injector });
  }

  protected async create() {
    if (this.busy() || this.files().length === 0) return;
    this.dropResult();
    this.note.set(null);
    const format = this.format();
    const job: ArchiveJob = { op: 'create', format, files: this.files().map((f) => ({ name: f.name, blob: f })) };
    const r = await this.run(job, format === 'zip' ? 'create-zip' : 'create-tgz', undefined, this.createTotal());
    if (r?.op === 'archive') this.setResult(r, format === 'zip' ? 'archive.zip' : 'archive.tar.gz');
  }

  // ---- shared

  protected cancel() {
    this.abort?.abort();
  }

  /** Cancel stands next to the file button and goes away when it is pressed. */
  protected cancelOpening() {
    this.cancel();
    this.keepFocus();
  }

  private async run(job: ArchiveJob, converter: string, source?: File, size = source?.size ?? 0): Promise<ArchiveResult | null> {
    this.view.start();
    this.error.set(null);
    const abort = (this.abort = new AbortController());
    this.busy.set(job.op === 'list' ? 'list' : job.op === 'extract' ? 'extract' : job.op === 'extractAll' ? 'all' : 'create');
    const report = { tool: 'archive', converter, inputExt: source ? extensionOf(source.name) : job.op === 'create' ? 'many' : 'none', sizeBytes: size };
    try {
      const out = await this.runner.run(job, { signal: abort.signal });
      void this.stats.record(report);
      return out;
    } catch (e) {
      if (this.abort !== abort) return null; // a newer file took over
      if (e instanceof ToolAbortedError) {
        this.note.set(this.i18n.t('Cancelled.'));
      } else {
        void this.stats.record({ ...report, error: e });
        this.error.set(this.i18n.t(e instanceof ToolError ? e.message : 'This archive could not be processed.'));
        this.view.error();
      }
      return null;
    } finally {
      if (this.abort === abort) {
        this.abort = null;
        this.busy.set(null);
      }
    }
  }

  private setResult(r: Extract<ArchiveResult, { op: 'archive' }>, name: string) {
    this.dropResult();
    this.resultUrl = URL.createObjectURL(r.blob);
    this.result.set({ url: this.resultUrl, name, size: r.blob.size, files: r.files, skipped: r.skipped });
    this.view.show();
  }

  private dropResult() {
    if (this.resultUrl) URL.revokeObjectURL(this.resultUrl);
    this.resultUrl = null;
    this.result.set(null);
  }

  private save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
