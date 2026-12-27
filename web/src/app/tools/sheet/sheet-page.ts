import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { NOT_TEXT } from '../../core/files/text-guard';
import { rejectedFileText } from '../../core/files/rejected-file';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService, extensionOf } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { formatBytes } from '../photo/photo';
import { Delimiter } from './sheet-csv';
import { CSV_ENCODINGS, CsvEncoding, decodeCsv, isKnownBinary } from './sheet-encoding';
import { CsvOptions, DEFAULT_CSV, DEFAULT_JSON, JsonOptions, Preview } from './sheet-export';
import { SheetJob, SheetResult, SheetView } from './sheet-job';
import { DEFAULT_LIMITS, SheetMeta, Truncation } from './sheet-model';
import { exportName } from './sheet-names';
import { SHEET_RUNNER } from './sheet-runner';
import { WorkbookKind } from './sheet-read';
import { followTab } from '../../core/search/follow-tab';
import { Tab, knownTab } from '../../core/search/tabs';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'sheet'>;
type Format = 'csv' | 'json';
type Busy = 'open' | 'view' | 'export' | 'create';

interface Exported { url: string; name: string; size: number; rows: number; head: string; text: string | null }
interface Created { url: string; name: string; size: number; rows: number; cols: number }

const TRUNCATED: Record<Truncation, string> = {
  rows: 'This sheet has more than 100,000 rows. Only the first 100,000 were read, so an export is not complete.',
  cols: 'This sheet has more than 1,000 columns. Only the first 1,000 were read, so an export is not complete.',
  cells: 'This sheet is very large. Only the first 5 million cells were read, so an export is not complete.',
};

/**
 * Open an .xlsx, .xlsm or .ods file, pick a sheet, look at the first rows and export it as CSV or JSON; or turn CSV into an
 * .xlsx file. The work runs in a worker on this device; cancelling terminates it. Nothing in the file is run or evaluated.
 */
@Component({
  selector: 'app-sheet-page',
  imports: [FileDrop, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sheet-page.html',
  styleUrl: './sheet-page.scss',
})
export class SheetPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(SHEET_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly fileDrop = viewChild(FileDrop);
  private abort: AbortController | null = null;
  private resultUrl: string | null = null;
  private createdUrl: string | null = null;
  /** True while the worker keeps an opened workbook. */
  private holding = false;

  protected readonly bytes = formatBytes;
  protected readonly mode = signal<Mode>('open');
  protected readonly busy = signal<Busy | null>(null);
  /** Any job except opening a spreadsheet, where a newer choice takes over. */
  protected readonly working = computed(() => this.busy() !== null && this.busy() !== 'open');
  protected readonly error = signal<string | null>(null);
  protected readonly note = signal<string | null>(null);

  // Open
  protected readonly check = new FileCheck();
  /** Why the last chosen spreadsheet was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly detail = computed(() => {
    const s = this.source();
    return s ? `${this.kind() === 'ods' ? 'ODS' : 'XLSX'} · ${this.i18n.t(this.sheets().length === 1 ? '{n} sheet' : '{n} sheets', { n: this.sheets().length })} · ${formatBytes(s.file.size)}` : '';
  });
  protected readonly source = signal<{ file: File; name: string } | null>(null);
  protected readonly kind = signal<WorkbookKind>('xlsx');
  protected readonly sheets = signal<SheetMeta[]>([]);
  protected readonly active = signal(0);
  protected readonly preview = signal<Preview | null>(null);
  protected readonly truncated = signal<Truncation | null>(null);
  protected readonly format = signal<Format>('csv');
  protected readonly csv = signal<CsvOptions>(DEFAULT_CSV);
  protected readonly json = signal<JsonOptions>(DEFAULT_JSON);
  protected readonly exported = signal<Exported | null>(null);
  protected readonly truncatedText = computed(() => { const t = this.truncated(); return t ? TRUNCATED[t] : null; });
  protected readonly formats: readonly { id: Format; label: string }[] = [{ id: 'csv', label: 'CSV' }, { id: 'json', label: 'JSON' }];
  protected readonly delimiters: readonly { id: Delimiter; label: string }[] = [
    { id: ',', label: 'Comma (,)' }, { id: ';', label: 'Semicolon (;)' }, { id: '\t', label: 'Tab' }, { id: '|', label: 'Pipe (|)' },
  ];
  protected readonly createDelimiters: readonly { id: Delimiter | 'auto'; label: string }[] = [{ id: 'auto', label: 'Detect' }, ...this.delimiters];

  // Create
  protected readonly csvCheck = new FileCheck();
  /** Why the last chosen CSV file was not opened. */
  protected readonly csvRejected = signal<string | null>(null);
  protected readonly csvText = signal('');
  protected readonly csvFile = signal<{ name: string; text: string; size: number; bytes: Uint8Array; encoding: CsvEncoding; guessed: boolean; lossy: boolean } | null>(null);
  protected readonly encodings = CSV_ENCODINGS;
  protected readonly delimiter = signal<Delimiter | 'auto'>('auto');
  protected readonly detectNumbers = signal(true);
  protected readonly boldHeader = signal(true);
  protected readonly sheetName = signal('Sheet1');
  protected readonly created = signal<Created | null>(null);
  protected readonly canCreate = computed(() => (this.csvFile()?.text ?? this.csvText()).trim() !== '');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.abort) {
        this.abort.abort(); // ends the worker, and with it whatever it kept
        this.holding = false;
      }
      this.dropExport();
      this.dropCreated();
      this.release();
    });
    const held = inject(FileHandoff).takeWithMode('sheet');
    if (held?.files[0]) {
      const tab = knownTab('sheet', held.mode);
      if (tab) this.setMode(tab);
      void (this.mode() === 'create' ? this.loadCsv(held.files[0]) : this.open(held.files[0]));
    }
    followTab('sheet', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    if (this.busy()) return;
    if (m !== 'open') this.release();
    // The message was on screen. One about a CSV that was still being read in the other tab is still to be read.
    (this.mode() === 'open' ? this.rejected : this.csvRejected).set(null);
    this.mode.set(m);
    this.error.set(null);
    this.note.set(null);
    this.dropExport();
    this.dropCreated();
  }

  protected sheetLabel(s: SheetMeta): string {
    return s.hidden ? `${s.name} (${this.i18n.t('hidden')})` : s.name;
  }

  protected readonly val = (ev: Event) => (ev.target as HTMLInputElement | HTMLSelectElement).value;
  protected readonly on = (ev: Event) => (ev.target as HTMLInputElement).checked;

  // ---- open

  protected onSheet(files: File[]) {
    void this.open(firstFile(files, (f) => /\.(xlsx|xlsm|ods)$/i.test(f.name))!);
  }

  /** Opens a file. The sheet on screen stays until the new one is there, so a wrong file or Cancel loses nothing. A newer file takes over. */
  private async open(file: File) {
    if (this.working()) return;
    this.stopOpening();
    this.view.start();
    this.mode.set('open');
    this.error.set(null);
    this.rejected.set(null);
    this.note.set(null);
    const problem = file.size === 0 ? 'That file is empty.' : file.size > DEFAULT_LIMITS.maxInput ? 'This file is larger than 100 MB, which is the most this page opens.' : null;
    if (problem) {
      this.check.cancel();
      this.refuse(file, this.i18n.t(problem));
      return;
    }
    this.holding = true; // from here on the worker may keep the new file, also when this fails half way
    const r = await this.check.check(() => this.run({ op: 'open', file, name: file.name }, 'open', file));
    if (r === OVERTAKEN) return;
    if (r) this.view.cancel(); // the file is only open; a button makes the result
    if (r?.op === 'opened') {
      this.dropExport();
      this.source.set({ file, name: file.name });
      this.kind.set(r.kind);
      this.sheets.set(r.sheets);
      this.active.set(r.active);
      this.show(r);
      return;
    }
    this.release(); // whatever the worker kept is not the sheet on screen; the next job reads that file again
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

  private show(v: SheetView) {
    this.preview.set(v.preview);
    this.truncated.set(v.truncated);
  }

  private release() {
    if (!this.holding) return;
    this.holding = false;
    void this.runner.run({ op: 'release' }).catch(() => undefined);
  }

  protected async pickSheet(ev: Event) {
    const s = this.source();
    const index = Number(this.val(ev));
    if (!s || this.busy() || !Number.isInteger(index) || index === this.active()) return;
    const previous = this.active();
    const select = ev.target as HTMLSelectElement;
    this.dropExport();
    this.note.set(null);
    const r = await this.run({ op: 'view', file: s.file, name: s.name, sheet: index }, 'view', s.file);
    if (r?.op === 'view') {
      // The active sheet changes only once its view is there, so Convert never exports a sheet that is not on screen.
      this.holding = true;
      this.active.set(index);
      this.show(r);
    } else {
      select.value = String(previous);
    }
  }

  protected setFormat(f: Format) {
    this.format.set(f);
    this.dropExport();
  }

  protected setCsv<K extends keyof CsvOptions>(key: K, value: CsvOptions[K]) {
    this.csv.update((o) => ({ ...o, [key]: value }));
    this.dropExport();
  }

  protected setJson<K extends keyof JsonOptions>(key: K, value: JsonOptions[K]) {
    this.json.update((o) => ({ ...o, [key]: value }));
    this.dropExport();
  }

  protected async exportSheet() {
    const s = this.source();
    if (!s || this.busy() || !this.preview()?.totalRows) return;
    this.dropExport();
    this.note.set(null);
    const f = this.format();
    const format = f === 'csv' ? ({ kind: 'csv', options: this.csv() } as const) : ({ kind: 'json', options: this.json() } as const);
    const r = await this.run({ op: 'export', file: s.file, name: s.name, sheet: this.active(), format }, f === 'csv' ? 'to-csv' : 'to-json', s.file);
    if (r?.op === 'export') {
      this.holding = true;
      const many = this.sheets().length > 1;
      const sheetName = many ? this.sheets()[this.active()]?.name ?? null : null;
      this.resultUrl = URL.createObjectURL(r.blob);
      this.exported.set({ url: this.resultUrl, name: exportName(s.name, sheetName, f), size: r.size, rows: r.rows, head: r.head, text: r.text });
      this.view.show();
    }
  }

  protected async copy() {
    const t = this.exported()?.text;
    if (t == null) return;
    try {
      await copyText(t);
      this.note.set(this.i18n.t('Copied.'));
    } catch {
      this.note.set(this.i18n.t('Copying is not possible here. Download the file instead.'));
    }
  }

  // ---- create

  protected onCsv(files: File[]) {
    void this.loadCsv(firstFile(files, (f) => /\.(csv|tsv|txt)$/i.test(f.name) || f.type.startsWith('text/'))!);
  }

  private async loadCsv(file: File) {
    if (this.busy()) return;
    this.view.start();
    this.csvRejected.set(null);
    const tried = await this.csvCheck.check(() => this.readCsv(file));
    if (tried === OVERTAKEN) return;
    if (typeof tried === 'string') {
      this.csvRejected.set(rejectedFileText(this.i18n, file.name, this.i18n.t(tried), this.csvFile()?.name));
      this.view.error();
      return;
    }
    this.view.cancel();
    this.dropCreated();
    if (this.mode() === 'create') {
      this.error.set(null);
      this.note.set(null);
    }
    this.csvFile.set({ name: file.name, size: file.size, bytes: tried, ...decodeCsv(tried) });
  }

  /** The bytes of a CSV file, or what is wrong with it. Text in another encoding is fine: that is chosen on the page. */
  private async readCsv(file: File): Promise<Uint8Array | string> {
    if (file.size === 0) return 'That file is empty.';
    if (file.size > DEFAULT_LIMITS.maxCsvChars) return 'This CSV is too large (limit 64 MB, 100,000 rows and 1,000 columns).';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      return isKnownBinary(bytes) ? NOT_TEXT : bytes;
    } catch {
      return 'This file could not be read.';
    }
  }

  protected setEncoding(ev: Event) {
    const f = this.csvFile();
    if (!f || this.busy()) return;
    this.csvFile.set({ ...f, ...decodeCsv(f.bytes, this.val(ev) as CsvEncoding) });
    this.dropCreated();
  }

  protected removeCsvFile() {
    if (this.busy()) return;
    this.csvCheck.cancel();
    this.csvRejected.set(null); // it may say that the removed file is still open
    this.csvFile.set(null);
    this.dropCreated();
    this.keepFocus();
  }

  /** The pressed button is gone now, and the focus with it. */
  private keepFocus() {
    afterNextRender(() => {
      if (!this.doc.activeElement || this.doc.activeElement === this.doc.body) this.fileDrop()?.focus();
    }, { injector: this.injector });
  }

  protected setCsvText(ev: Event) {
    this.csvText.set(this.val(ev));
    this.dropCreated();
  }

  protected touchCreate() {
    this.dropCreated();
  }

  protected async create() {
    if (this.busy() || this.csvCheck.running() || !this.canCreate()) return;
    this.dropCreated();
    this.note.set(null);
    const file = this.csvFile();
    const text = file?.text ?? this.csvText();
    const job: SheetJob = { op: 'toXlsx', text, delimiter: this.delimiter(), options: { detectNumbers: this.detectNumbers(), boldHeader: this.boldHeader(), sheetName: this.sheetName() } };
    const r = await this.run(job, 'csv-to-xlsx', undefined, file?.size ?? text.length, file ? extensionOf(file.name) : 'none');
    if (r?.op === 'xlsx') {
      this.createdUrl = URL.createObjectURL(r.blob);
      this.created.set({ url: this.createdUrl, name: exportName(file?.name ?? 'spreadsheet', null, 'xlsx'), size: r.blob.size, rows: r.rows, cols: r.cols });
      this.view.show();
    }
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

  private async run(job: SheetJob, converter: string, source?: File, size = source?.size ?? 0, inputExt = source ? extensionOf(source.name) : 'none'): Promise<SheetResult | null> {
    this.view.start();
    this.error.set(null);
    const abort = (this.abort = new AbortController());
    this.busy.set(job.op === 'open' ? 'open' : job.op === 'view' ? 'view' : job.op === 'export' ? 'export' : 'create');
    const report = { tool: 'sheet', converter, inputExt, sizeBytes: size };
    try {
      const out = await this.runner.run(job, { signal: abort.signal });
      void this.stats.record(report);
      return out;
    } catch (e) {
      if (this.abort !== abort) return null; // a newer file took over
      if (e instanceof ToolAbortedError) {
        this.note.set(this.i18n.t('Cancelled.'));
        this.holding = false;
      } else {
        void this.stats.record({ ...report, error: e });
        this.error.set(this.i18n.t(e instanceof ToolError ? e.message : 'This spreadsheet could not be processed.'));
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

  private dropExport() {
    if (this.resultUrl) URL.revokeObjectURL(this.resultUrl);
    this.resultUrl = null;
    this.exported.set(null);
  }

  private dropCreated() {
    if (this.createdUrl) URL.revokeObjectURL(this.createdUrl);
    this.createdUrl = null;
    this.created.set(null);
  }
}
