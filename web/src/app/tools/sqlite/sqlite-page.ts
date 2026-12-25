import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CodeEditor } from '../../core/code-editor/code-editor';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { rejectedFileText } from '../../core/files/rejected-file';
import { looksBinary } from '../../core/files/text-guard';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService, extensionOf } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { BrowseResult, RunResult } from './sqlite-engine';
import { tableNameFromFile } from './sqlite-csv';
import { DB_EXTENSIONS, downloadDbName, validateDbFile } from './sqlite-file';
import { Cell, ERR, LIMITS, Schema, SchemaObject, SqliteError } from './sqlite-model';
import { GridSort, SqliteGrid } from './sqlite-grid';
import { SqliteJob, SqliteResult } from './sqlite-job';
import { clampPage, pageCount, rangeOf } from './sqlite-pager';
import { SQLITE_RUNNER } from './sqlite-runner';
import { coerceEdit, editText as cellEditText } from './sqlite-values';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Tab = 'browse' | 'sql';
type Fmt = 'csv' | 'json';

/** "Working" and Stop appear only for jobs that take longer than this, so quick ones do not move the page. */
const SLOW_MS = 250;

const isDbName = (f: File) => DB_EXTENSIONS.some((ext) => f.name.toLowerCase().endsWith(ext));

const SAMPLE_SQL = 'SELECT name, type FROM sqlite_schema ORDER BY name;';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Open a SQLite database (or make an empty one), look at its tables, run SQL and change rows. The engine is SQLite compiled to
 * WebAssembly in a worker, on an in-memory copy: nothing is stored or uploaded. Stopping a long query terminates the worker,
 * and the page then opens its last saved copy again.
 */
@Component({
  selector: 'app-sqlite-page',
  imports: [FormsModule, NgTemplateOutlet, SqliteGrid, CodeEditor, FileDrop, ResultArea],
  host: { '(window:beforeunload)': 'onUnload($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sqlite-page.html',
  styleUrl: './sqlite-page.scss',
})
export class SqlitePage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(SQLITE_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private abort: AbortController | null = null;
  /** The page was left: nothing may start a worker or wait for a render any more. */
  private destroyed = false;

  protected readonly bytes = formatBytes;
  protected readonly limits = LIMITS;
  protected readonly check = new FileCheck();
  /** Why the last chosen database was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly busy = signal<string | null>(null);
  /** The running job has lasted long enough to show Stop. */
  protected readonly slow = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly note = signal<string | null>(null);

  private readonly fileDrop = viewChild.required(FileDrop);
  private readonly noteLine = viewChild<ElementRef<HTMLElement>>('noteLine');
  private readonly slowLine = viewChild<ElementRef<HTMLElement>>('slowLine');

  // The open database. `baseline` is the last saved copy (the opened file or the last download); null for a new empty database.
  protected readonly name = signal('');
  protected readonly size = signal(0);
  protected readonly open = signal(false);
  protected readonly dirty = signal(false);
  private baseline: Blob | null = null;
  protected readonly schema = signal<Schema | null>(null);
  protected readonly tab = signal<Tab>('browse');

  // Browse
  protected readonly selected = signal<string | null>(null);
  protected readonly browse = signal<BrowseResult | null>(null);
  protected readonly filter = signal('');
  protected filterDraft = '';
  protected readonly sort = signal<GridSort | null>(null);
  private page = 0;
  protected readonly selectedObject = computed<SchemaObject | null>(() => this.schema()?.objects.find((o) => o.name === this.selected()) ?? null);
  protected readonly pages = computed(() => pageCount(this.browse()?.total ?? 0, LIMITS.pageSize));
  protected readonly range = computed(() => {
    const b = this.browse();
    return b ? rangeOf(b.page, b.total, LIMITS.pageSize) : { from: 0, to: 0 };
  });
  protected readonly columnNames = computed(() => this.browse()?.columns.map((c) => c.name) ?? []);

  // Edit and insert
  protected readonly editing = signal<{ row: number; col: number; column: string } | null>(null);
  protected editText = '';
  private editOriginal: Cell = null;
  /** The visitor typed in the box; an untouched box over a NULL cell stays NULL instead of becoming ''. */
  private editTouched = false;
  protected readonly editBox = viewChild<ElementRef<HTMLTextAreaElement>>('editBox');
  protected readonly grid = viewChild(SqliteGrid);
  protected readonly inserting = signal(false);
  private readonly insertFields = viewChild<ElementRef<HTMLElement>>('insertFields');
  private readonly addRow = viewChild<ElementRef<HTMLButtonElement>>('addRow');
  private readonly saveRow = viewChild<ElementRef<HTMLButtonElement>>('saveRow');
  protected insertValues: Record<string, string> = {};
  protected insertEmpty: Record<string, boolean> = {};

  // CSV export options (both off by default)
  protected csvProtect = false;
  protected csvBom = false;

  // SQL
  protected sql = SAMPLE_SQL;
  protected readonly result = signal<RunResult | null>(null);
  protected readonly resultMessage = signal<string | null>(null);

  // Import
  protected readonly importing = signal<{ text: string; fileName: string } | null>(null);
  protected importName = '';
  protected importHeader = true;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.abort?.abort();
      this.runner.dispose();
    });
    effect((onCleanup) => {
      if (this.busy() === null) return this.slow.set(false);
      const timer = setTimeout(() => this.slow.set(true), SLOW_MS);
      onCleanup(() => clearTimeout(timer));
    });
    // An error, or Working and Stop, can appear outside the visible part of a phone screen.
    effect(() => {
      if (this.error() || this.rejected()) this.view.error();
    });
    effect(() => {
      if (this.slow()) this.slowLine()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    });
    const held = inject(FileHandoff).take('sqlite');
    if (held?.[0]) void this.openFile(held[0]);
  }

  /** Route guard: leaving drops the database, so ask first when it has unsaved changes. */
  canLeave(): boolean {
    return !this.dirty() || this.confirmDiscard();
  }

  protected onUnload(ev: BeforeUnloadEvent) {
    if (this.dirty()) ev.preventDefault();
  }

  private confirmDiscard(): boolean {
    return !!this.doc.defaultView?.confirm(this.i18n.t('The open database has unsaved changes. Replace it and lose them?'));
  }

  // ---- open and create

  protected onFiles(files: File[]) {
    void this.openFile(firstFile(files, isDbName)!);
  }

  /**
   * Looks at the start of the file, asks about unsaved changes and opens it. The engine keeps the open database, with its changes,
   * when the new file cannot be read.
   */
  protected async openFile(file: File) {
    if (this.busy()) return;
    this.rejected.set(null);
    const problem = await this.check.check(async () => {
      const found = await this.problemOf(file);
      if (!found) await this.idle(); // a query may have started meanwhile; the file waits for it
      return found;
    });
    if (problem === OVERTAKEN) return;
    if (problem) {
      void this.stats.record({ tool: 'sqlite', converter: 'open', inputExt: extensionOf(file.name), sizeBytes: file.size, error: Object.assign(new Error(problem.kind), { kind: problem.kind }) });
      return this.refuse(file, this.i18n.t(problem.text));
    }
    if (this.dirty() && !this.confirmDiscard()) {
      this.check.cancel(); // nothing opened, so nothing is announced
      return;
    }
    this.error.set(null);
    this.note.set(null);
    const r = await this.check.check(() => this.call({ op: 'open', file }, 'open', extensionOf(file.name), file.size));
    if (r === OVERTAKEN) return;
    if (r?.op === 'opened') return this.adopt(file.name, r, file);
    const reason = this.error();
    this.error.set(null);
    if (reason) this.refuse(file, reason);
    else this.check.cancel(); // stopped, which the note says
  }

  private idle(): Promise<void> {
    if (!this.busy()) return Promise.resolve();
    return new Promise((done) => {
      const watch = effect(() => {
        if (this.busy()) return;
        watch.destroy();
        done();
      }, { injector: this.injector });
    });
  }

  /** What the size and the first bytes say: an English text and a kind for statistics, or null. */
  private async problemOf(file: File): Promise<{ text: string; kind: string } | null> {
    try {
      validateDbFile(new Uint8Array(await file.slice(0, 18).arrayBuffer()), file.size);
      return null;
    } catch (e) {
      if (!(e instanceof SqliteError)) return { text: 'This file could not be read.', kind: 'unreadable' };
      // The button that the longer text names is only there while nothing is open.
      return { text: e.kind === 'empty' && this.open() ? 'That file is empty.' : e.message, kind: e.kind };
    }
  }

  private refuse(file: File, reason: string) {
    this.rejected.set(rejectedFileText(this.i18n, file.name, reason, this.open() ? this.name() : undefined));
  }

  protected async newDatabase() {
    if (this.busy()) return;
    if (this.dirty() && !this.confirmDiscard()) return;
    this.check.cancel();
    this.rejected.set(null);
    this.error.set(null);
    this.note.set(null);
    const r = await this.call({ op: 'new' }, 'new', 'none', 0);
    if (r?.op === 'opened') this.adopt('database.db', r, null);
    this.keepFocus();
  }

  /** The pressed button is gone now, and the focus with it. */
  private keepFocus() {
    this.afterRender(() => {
      if (!this.doc.activeElement || this.doc.activeElement === this.doc.body) this.fileDrop().focus();
    });
  }

  private adopt(name: string, r: Extract<SqliteResult, { op: 'opened' }>, baseline: Blob | null) {
    this.baseline = baseline;
    this.name.set(name);
    this.size.set(r.size);
    this.open.set(true);
    this.dirty.set(false);
    this.schema.set(r.schema);
    this.result.set(null);
    this.resultMessage.set(null);
    this.browse.set(null);
    this.selected.set(null);
    this.editing.set(null);
    this.inserting.set(false);
    this.importing.set(null);
    const first = r.schema.objects[0]?.name;
    this.tab.set(first ? 'browse' : 'sql');
    if (first) void this.selectTable(first);
  }

  protected async closeDb() {
    if (this.busy()) return;
    if (this.dirty() && !this.confirmDiscard()) return;
    this.check.cancel();
    this.rejected.set(null);
    await this.call({ op: 'close' }, 'close', 'none', 0, false);
    this.open.set(false);
    this.dirty.set(false);
    this.baseline = null;
    this.schema.set(null);
    this.browse.set(null);
    this.selected.set(null);
    this.result.set(null);
    this.importing.set(null);
    this.error.set(null);
    this.note.set(null);
    this.keepFocus();
  }

  // ---- shared plumbing

  private afterRender(fn: () => void) {
    if (!this.destroyed) afterNextRender(fn, { injector: this.injector });
  }

  protected setTab(tab: Tab) {
    if (tab === this.tab()) return;
    this.tab.set(tab);
    if (this.busy()) return;
    this.error.set(null);
    this.note.set(null);
  }

  /** Stops the running job. The worker (and the database in it) is gone, so the last saved copy is opened again. */
  protected cancel() {
    if (!this.slow()) return; // the second click of a double click, after the first one already stopped the job
    if (this.dirty() && !this.doc.defaultView?.confirm(this.i18n.t('Stopping ends the engine. The changes made since the last saved copy (the opened file or the last "Download database") will be lost. Stop anyway? A download is not possible while the engine is busy.'))) return;
    this.abort?.abort();
  }

  /**
   * Opens the last saved copy again after `lost` was stopped or crashed the engine. Reading rows is not repeated when that was the
   * lost job: an endless view would only hang again. This step can be stopped too (Stop comes back after the usual delay); the
   * database is then closed.
   */
  private async recover(lost: SqliteJob): Promise<void> {
    const had = this.dirty();
    this.dirty.set(false); // those changes went with the worker
    const abort = (this.abort = new AbortController());
    this.slow.set(false);
    this.busy.set('reopen');
    try {
      const r = await this.runner.run(this.baseline ? { op: 'open', file: this.baseline } : { op: 'new' }, { signal: abort.signal });
      if (r.op !== 'opened') return;
      this.schema.set(r.schema);
      this.size.set(r.size);
      this.editing.set(null);
      this.result.set(null);
      this.resultMessage.set(null);
      const sel = this.selected();
      if (lost.op !== 'browse' && r.schema.objects.some((o) => o.name === sel)) await this.loadBrowse();
      else {
        this.selected.set(null);
        this.browse.set(null);
        this.inserting.set(false);
      }
      if (this.destroyed || !this.open()) return; // reading the rows was stopped as well, and so was opening the copy
      this.note.set(this.i18n.t(had ? 'Stopped. The database was opened again from its last saved copy, so changes since then are lost.' : 'Stopped. The database was opened again from its last saved copy.'));
    } catch (e) {
      if (this.destroyed) return;
      this.runner.dispose();
      this.open.set(false);
      this.baseline = null;
      if (e instanceof ToolAbortedError) this.note.set(this.i18n.t('Stopped before the last saved copy was open again, so the database was closed.'));
      else this.error.set(this.i18n.t(ERR.crash));
    } finally {
      if (this.abort === abort) this.abort = null;
    }
  }

  /** Sends a job. Returns null after an error (shown on screen) or a cancel. `track` records a content-free usage event. */
  private async call(job: SqliteJob, converter: string, ext: string, size: number, track = true): Promise<SqliteResult | null> {
    if (this.destroyed) return null;
    const abort = (this.abort = new AbortController());
    this.busy.set(converter);
    const report = { tool: 'sqlite', converter, inputExt: ext, sizeBytes: size };
    try {
      const out = await this.runner.run(job, { signal: abort.signal });
      if (job.op !== 'close') this.dirty.set(out.dirty);
      if (track) void this.stats.record(report);
      return out;
    } catch (e) {
      if (this.destroyed) return null;
      if (e instanceof ToolAbortedError) {
        this.view.cancel();
        if (this.open()) await this.recover(job);
        else this.note.set(this.i18n.t('Cancelled.'));
        // The Stop button is gone, so its focus goes to the line that says what happened.
        this.afterRender(() => this.noteLine()?.nativeElement.focus());
        return null;
      }
      const kind = e instanceof ToolError ? e.kind : 'unexpected';
      // Only the kind goes into statistics: SQL messages can contain names from the database.
      if (track) void this.stats.record({ ...report, error: Object.assign(new Error(kind), { kind }) });
      if (kind === 'engine_crash' || kind === 'worker_crash' || kind === 'load_failed') {
        this.runner.dispose();
        if (this.open()) await this.recover(job);
        this.error.set(this.i18n.t(ERR.crash));
      } else {
        this.error.set(e instanceof ToolError && kind !== 'unexpected' ? this.i18n.t(e.message) : this.i18n.t('The database could not be processed.'));
      }
      return null;
    } finally {
      if (this.abort === abort) this.abort = null;
      this.busy.set(null);
    }
  }

  private async refreshSchema() {
    if (this.destroyed) return;
    const r = await this.runner.run({ op: 'schema' }).catch(() => null);
    if (r?.op === 'schema') {
      this.schema.set(r.schema);
      this.dirty.set(r.dirty);
    }
  }

  // ---- browse

  protected async selectTable(name: string) {
    if (this.busy()) return;
    this.note.set(null);
    this.tab.set('browse');
    this.selected.set(name);
    this.page = 0;
    this.filter.set('');
    this.filterDraft = '';
    this.sort.set(null);
    this.editing.set(null);
    this.inserting.set(false);
    await this.loadBrowse();
  }

  /** Reads the rows of the open table. False when that failed, or was stopped or crashed (the database was then opened again). */
  private async loadBrowse(): Promise<boolean> {
    const table = this.selected();
    if (!table) return false;
    this.error.set(null);
    const r = await this.call({ op: 'browse', req: { table, page: this.page, filter: this.filter(), sort: this.sort() } }, 'browse', 'db', this.size(), false);
    if (r?.op === 'browse') {
      this.browse.set(r.browse);
      this.page = r.browse.page;
      return true;
    }
    if (this.error() === this.i18n.t(ERR.noTable)) {
      this.selected.set(null);
      this.browse.set(null);
      await this.refreshSchema();
    }
    return false;
  }

  protected applyFilter() {
    if (this.busy()) return;
    this.note.set(null);
    this.filter.set(this.filterDraft);
    this.page = 0;
    void this.loadBrowse();
  }

  protected clearFilter() {
    this.filterDraft = '';
    this.applyFilter();
  }

  protected sortBy(column: string) {
    if (this.busy()) return; // a second job would take over Stop from the running one
    this.note.set(null);
    const s = this.sort();
    this.sort.set(s?.column !== column ? { column, dir: 'asc' } : s.dir === 'asc' ? { column, dir: 'desc' } : null);
    this.page = 0;
    void this.loadBrowse();
  }

  protected goTo(delta: number) {
    const b = this.browse();
    if (!b || this.busy()) return;
    this.note.set(null);
    this.page = clampPage(b.page + delta, b.total, LIMITS.pageSize);
    void this.loadBrowse();
  }

  // ---- edit

  protected startEdit(e: { row: number; col: number }) {
    const b = this.browse();
    if (!b?.editable) return;
    const cell = b.rows[e.row][e.col];
    const column = b.columns[e.col];
    if (column.generated) {
      this.note.set(this.i18n.t('This column is calculated by the database and cannot be changed.'));
      return;
    }
    this.note.set(null);
    this.inserting.set(false);
    this.editText = cellEditText(cell);
    this.editOriginal = cell;
    this.editTouched = false;
    this.editing.set({ row: e.row, col: e.col, column: column.name });
    this.afterRender(() => this.editBox()?.nativeElement.focus());
  }

  protected onEditInput(text: string) {
    this.editText = text;
    this.editTouched = true;
  }

  protected cancelEdit() {
    const e = this.editing();
    this.editing.set(null);
    if (e) this.focusCell(e.row, e.col);
  }

  /** Puts focus back on the cell button once the grid has been drawn again. */
  private focusCell(row: number, col: number) {
    this.afterRender(() => this.grid()?.focusCell(row, col));
  }

  protected saveEdit(asNull: boolean) {
    const e = this.editing();
    const b = this.browse();
    const table = this.selected();
    if (!e || !b?.keys || !table) return;
    const original = this.editOriginal;
    // Nothing changed: no write, so the database does not turn "unsaved" for nothing.
    const unchanged = asNull ? original === null : original === null ? !this.editTouched : this.editText === cellEditText(original);
    if (unchanged) {
      this.cancelEdit();
      return;
    }
    const value = asNull ? null : coerceEdit(original, this.editText);
    void this.change({ op: 'update', table, column: e.column, key: b.keys[e.row], value }, false).then(() => {
      if (!this.editing()) this.focusCell(e.row, e.col);
    });
  }

  protected async deleteRow(row: number) {
    const b = this.browse();
    const table = this.selected();
    if (!b?.keys || !table || this.busy()) return;
    if (!this.doc.defaultView?.confirm(this.i18n.t('Delete this row? This cannot be undone, except by opening the saved copy again.'))) return;
    await this.change({ op: 'delete', table, key: b.keys[row] }, true);
  }

  protected openInsert() {
    const b = this.browse();
    if (!b?.editable) return;
    this.note.set(null);
    this.insertValues = {};
    this.insertEmpty = {};
    this.editing.set(null);
    this.inserting.set(true);
    this.afterRender(() => this.insertFields()?.nativeElement.querySelector('input')?.focus());
  }

  protected cancelInsert() {
    this.inserting.set(false);
    this.addRow()?.nativeElement.focus();
  }

  protected setInsert(column: string, value: string) {
    this.insertValues = { ...this.insertValues, [column]: value };
  }

  protected setInsertEmpty(column: string, on: boolean) {
    this.insertEmpty = { ...this.insertEmpty, [column]: on };
  }

  protected async submitInsert() {
    const table = this.selected();
    if (!table || this.busy()) return;
    const values: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(this.insertValues)) if (v !== '') values[k] = v;
    for (const [k, on] of Object.entries(this.insertEmpty)) if (on) values[k] = ''; // an explicit empty text, not the default
    await this.change({ op: 'insert', table, values }, true);
    // The button was disabled or its panel is gone, which drops focus on <body>. Leave focus alone when it already is somewhere useful.
    this.afterRender(() => {
      if (this.doc.activeElement && this.doc.activeElement !== this.doc.body) return;
      // No scrolling: the error line under the button was just scrolled into view.
      (this.inserting() ? this.saveRow() : this.addRow())?.nativeElement.focus({ preventScroll: true });
    });
  }

  private async change(job: Extract<SqliteJob, { op: 'update' | 'insert' | 'delete' }>, counts: boolean) {
    if (this.busy()) return;
    this.error.set(null);
    this.note.set(null);
    const r = await this.call(job, 'edit', 'db', this.size());
    if (r?.op !== 'changed') return;
    this.editing.set(null);
    this.inserting.set(false);
    if (r.changes === 0) this.note.set(this.i18n.t('No row was changed. It may have been removed.'));
    if (!(await this.loadBrowse())) return;
    if (counts) await this.refreshSchema();
  }

  // ---- SQL

  /** `clicked`: Run was pressed, not the shortcut in the editor, where the focus stays. */
  protected async runSql(clicked = false) {
    if (this.busy() || !this.sql.trim()) return;
    this.view.start();
    if (!(await this.runStatements()) || this.error()) return; // an error comes into view by itself, see the constructor
    if (clicked) this.view.show();
    else this.view.announce();
  }

  /** False when nothing ran: the text is too long, or the query was stopped or lost its engine. */
  private async runStatements(): Promise<boolean> {
    this.error.set(null);
    this.note.set(null);
    if (this.sql.length > LIMITS.maxSql) {
      this.error.set(this.i18n.t(ERR.sqlTooLong));
      return false;
    }
    const r = await this.call({ op: 'run', sql: this.sql }, 'query', 'db', this.size());
    if (r?.op !== 'run') return false;
    const run = r.run;
    this.result.set(run);
    this.editing.set(null);
    const ms = run.ms < 10 ? run.ms.toFixed(2) : String(Math.round(run.ms));
    if (!run.ok) {
      const base = run.statements > 1 ? this.i18n.t('Statement {n} of {total} failed: {message}', { n: run.failedAt ?? 1, total: run.statements, message: run.error ?? '' }) : this.i18n.t('Error: {message}', { message: run.error ?? '' });
      this.error.set(run.failedAt && run.failedAt > 1 ? `${base.replace(/[.\s]+$/, '')}. ${this.i18n.t('The statements before it were already applied.')}` : base);
      this.resultMessage.set(null);
      void this.stats.record({ tool: 'sqlite', converter: 'query', inputExt: 'db', sizeBytes: this.size(), error: Object.assign(new Error('sql_error'), { kind: 'sql_error' }) });
    } else if (run.grid) {
      const n = run.grid.rows.length;
      let m = this.i18n.t('Done in {ms} ms. Rows returned: {n}.', { ms, n: run.shownLimited ? `${n}+` : n });
      if (run.changes > 0) m += ' ' + this.i18n.t('Rows affected: {n}.', { n: run.changes });
      this.resultMessage.set(m);
    } else {
      this.resultMessage.set(this.i18n.t('Done in {ms} ms. Rows affected: {n}.', { ms, n: run.changes }));
    }
    if (run.changed) {
      // Reloading the open table clears the error line, so keep the one this run produced. Not when the reload was stopped or
      // failed: the applied statements are then gone with the engine, and the page already says what happened.
      const kept = this.error();
      await this.refreshSchema();
      if (this.selected() && (await this.loadBrowse()) && kept) this.error.set(kept);
    }
    return true;
  }

  // ---- export

  protected async downloadDb() {
    if (this.busy()) return;
    this.error.set(null);
    const r = await this.call({ op: 'exportDb' }, 'export-db', 'db', this.size());
    if (r?.op !== 'file') return;
    this.baseline = r.blob;
    this.size.set(r.blob.size);
    this.save(r.blob, downloadDbName(this.name()));
    this.note.set(this.i18n.t('Saved. This is now the copy the page returns to if you stop a query.'));
  }

  protected async exportTable(format: Fmt) {
    const table = this.selected();
    if (!table || this.busy()) return;
    const r = await this.call({ op: 'exportTable', table, format, csv: this.csvOptions() }, `export-${format}`, 'db', this.size());
    if (r?.op === 'file') this.finishExport(r, `${table}.${format}`);
  }

  protected async exportResult(format: Fmt) {
    if (this.busy()) return;
    const r = await this.call({ op: 'exportResult', format, csv: this.csvOptions() }, `export-${format}`, 'db', this.size());
    if (r?.op === 'file') this.finishExport(r, `result.${format}`);
  }

  private csvOptions() {
    return { protect: this.csvProtect, bom: this.csvBom };
  }

  private finishExport(r: Extract<SqliteResult, { op: 'file' }>, name: string) {
    this.save(r.blob, name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_'));
    this.note.set(r.limited ? this.i18n.t('Only the first {n} rows were exported.', { n: LIMITS.maxExportRows.toLocaleString('en-US') }) : null);
  }

  private save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = this.doc.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  // ---- import CSV

  protected async onPickCsv(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f || this.busy()) return;
    this.error.set(null);
    this.note.set(null);
    if (f.size > LIMITS.maxCsvBytes) {
      this.refuseCsv(f, ERR.csvTooBig);
      return;
    }
    const text = await f.text();
    if (looksBinary(text)) {
      this.refuseCsv(f, ERR.csvBinary);
      return;
    }
    this.importName = tableNameFromFile(f.name);
    this.importing.set({ text, fileName: f.name });
  }

  private refuseCsv(file: File, reason: string) {
    this.error.set(rejectedFileText(this.i18n, file.name, this.i18n.t(reason), this.importing()?.fileName));
  }

  protected cancelImport() {
    this.importing.set(null);
  }

  protected async runImport() {
    const imp = this.importing();
    if (!imp || this.busy()) return;
    this.view.start();
    const name = this.importName.trim();
    const r = await this.call({ op: 'import', name, text: imp.text, header: this.importHeader }, 'import-csv', 'csv', imp.text.length);
    if (r?.op !== 'imported') return;
    this.importing.set(null);
    await this.refreshSchema();
    await this.selectTable(name);
    if (this.selected() !== name) return this.view.cancel();
    this.note.set(this.i18n.t('Imported {rows} rows into a new table.', { rows: r.rows }));
    this.view.show(); // the import form is gone, so the focus goes to the new table
  }
}
