import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CsvToolService } from './csv-tool.service';
import { CsvResult } from './csv-parse';
import * as E from './csv-edit';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { rejectedFileText } from '../../core/files/rejected-file';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { Shortcuts } from '../../core/shortcuts/shortcuts.service';
import { FileDrop } from '../../shared/file-drop';
import { resultView } from '../../shared/result-view';

const PAGE_SIZE = 100;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

interface ViewRow { r: string[]; i: number }

@Component({
  selector: 'app-csv-page',
  imports: [FormsModule, FileDrop],
  providers: [CsvToolService],
  host: { '(document:paste)': 'onPaste($event)', '(document:keydown)': 'onKey($event)', '(window:beforeunload)': 'onUnload($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csv-page.html',
  styleUrl: './csv-page.scss',
})
export class CsvPage {
  private readonly tool = inject(CsvToolService);
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  private readonly keys = inject(Shortcuts);

  private readonly errors = resultView();

  protected readonly data = signal<CsvResult | null>(null);
  protected readonly fileLabel = signal('');
  protected readonly check = new FileCheck();
  /** Why the last chosen file or pasted text was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly name = computed(() => (this.data() ? this.shownName(this.fileLabel()) : null));
  protected readonly detail = computed(() => {
    const d = this.data();
    if (!d) return '';
    const parts = [formatBytes(d.inputBytes), this.i18n.t('{n} rows', { n: d.rows.length }), this.i18n.t('{n} columns', { n: d.headers.length })];
    if (this.dirty()) parts.push(this.i18n.t('unsaved changes'));
    return parts.join(' · ');
  });
  protected readonly query = signal('');
  protected readonly sort = signal<{ col: number; dir: 1 | -1 } | null>(null);
  protected readonly page = signal(0);

  // Editing
  protected readonly editing = signal(false);
  protected readonly dirty = signal(false);
  protected readonly col = signal(0);
  /** The status line: an English text plus its parameters, translated when shown. */
  protected readonly note = signal<{ k: string; p?: Record<string, string | number> }>({ k: '' });
  protected readonly findText = signal('');
  protected readonly replaceText = signal('');
  protected readonly useRegex = signal(false);
  protected readonly matchCase = signal(false);
  protected readonly fillValue = signal('');
  protected readonly exportFormat = signal<E.ExportFormat>('csv');
  protected readonly exportDelimiter = signal<',' | ';' | '|'>(',');
  protected readonly exportCrlf = signal(false);
  protected readonly protect = signal(false);
  protected readonly formulaCells = computed(() => (this.editing() && this.data() ? E.countFormulaCells(this.table()) : 0));
  protected readonly canEdit = computed(() => {
    const d = this.data();
    return !!d && d.rows.length * Math.max(1, d.headers.length) <= E.MAX_EDIT_CELLS;
  });
  private history = new E.History<CsvResult>();
  protected readonly historyTick = signal(0);
  protected readonly canUndo = computed(() => { this.historyTick(); return this.history.canUndo; });
  protected readonly canRedo = computed(() => { this.historyTick(); return this.history.canRedo; });
  protected readonly maxCells = E.MAX_EDIT_CELLS;

  /** Rows as shown (searched and sorted), each with its place in the data so edits hit the right row. */
  protected readonly view = computed<ViewRow[]>(() => {
    const d = this.data();
    if (!d) return [];
    const q = this.query().trim().toLowerCase();
    let rows: ViewRow[] = d.rows.map((r, i) => ({ r, i }));
    if (q) rows = rows.filter((x) => x.r.some((c) => c.toLowerCase().includes(q)));
    const s = this.sort();
    if (s) rows = [...rows].sort((a, b) => collator.compare(a.r[s.col] ?? '', b.r[s.col] ?? '') * s.dir);
    return rows;
  });
  protected readonly pageRows = computed(() => this.view().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.view().length / PAGE_SIZE)));
  protected readonly firstRow = computed(() => (this.view().length === 0 ? 0 : this.page() * PAGE_SIZE + 1));
  protected readonly lastRow = computed(() => Math.min(this.view().length, (this.page() + 1) * PAGE_SIZE));
  protected readonly pageStart = computed(() => this.page() * PAGE_SIZE);

  constructor() {
    const held = inject(FileHandoff).take('csv');
    if (held) void this.load(held[0]);
  }

  protected onFiles(files: File[]) {
    void this.load(firstFile(files, (f) => /\.(csv|tsv|txt)$/i.test(f.name) || f.type === 'text/csv')!);
  }

  private shownName(label: string): string {
    return label === 'Pasted text' ? this.i18n.t('Pasted text') : label;
  }

  /** Ctrl/Cmd+V anywhere on the page (outside text fields) opens the pasted text. */
  protected async onPaste(ev: ClipboardEvent) {
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (this.dirty()) return; // a stray paste must not replace edited work
    const text = ev.clipboardData?.getData('text/plain');
    if (!text?.trim()) return;
    ev.preventDefault();
    await this.loadText(text);
  }

  protected async viewText(text: string) {
    if (text.trim()) await this.loadText(text);
  }

  private load(file: File) {
    return this.show(async () => {
      if (file.size === 0) throw new Error('That file is empty.');
      return this.tool.open(file);
    }, file.name); // name shown to the user only, never sent
  }

  private loadText(text: string) {
    return this.show(() => this.tool.openText(text), 'Pasted text');
  }

  /** The table on screen stays until the new one is there. Only then comes the question about unsaved changes, so a bad file never asks it. */
  private async show(open: () => Promise<CsvResult>, label: string) {
    this.errors.start();
    this.rejected.set(null);
    let d: CsvResult | typeof OVERTAKEN;
    try {
      d = await this.check.check(open);
    } catch (e) {
      const reason = this.i18n.t(e instanceof Error ? e.message : 'Could not open this file.');
      this.rejected.set(rejectedFileText(this.i18n, this.shownName(label), reason, this.name() ?? undefined));
      this.errors.error();
      return;
    }
    if (d === OVERTAKEN) return;
    this.errors.cancel();
    const cell = this.keepTyped();
    if (this.dirty() && !this.doc.defaultView?.confirm(this.i18n.t('You have unsaved changes. Open another file and discard them?'))) {
      this.check.cancel(); // nothing opened, so nothing is announced
      cell?.focus();
      return;
    }
    const t = E.normalize(d);
    this.data.set({ ...d, headers: t.headers, rows: t.rows });
    this.fileLabel.set(label);
    this.query.set('');
    this.sort.set(null);
    this.page.set(0);
    this.editing.set(false);
    this.dirty.set(false);
    this.col.set(0);
    this.note.set({ k: '' });
    this.history.clear();
    this.history.setLimit(Math.max(5, Math.min(100, Math.floor(5_000_000 / Math.max(1, t.rows.length * t.headers.length)))));
    this.historyTick.update((n) => n + 1);
    this.exportDelimiter.set(d.delimiter === ';' ? ';' : d.delimiter === '|' ? '|' : ',');
    this.exportFormat.set(d.delimiter === '\t' ? 'tsv' : 'csv');
  }

  /** Text in a cell is kept when the cell loses the focus. Without this it would be lost, or be written into the next table. */
  private keepTyped(): HTMLElement | null {
    const el = this.doc.activeElement as HTMLElement | null;
    if (!el?.matches('.cell')) return null;
    el.blur();
    return el;
  }

  protected setQuery(v: string) { this.query.set(v); this.page.set(0); }

  protected toggleSort(col: number) {
    const s = this.sort();
    this.sort.set(!s || s.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null);
    this.page.set(0);
  }

  protected sortMark(col: number) {
    const s = this.sort();
    return s?.col === col ? (s.dir === 1 ? '↑' : '↓') : '';
  }

  protected ariaSort(col: number) {
    const s = this.sort();
    return s?.col === col ? (s.dir === 1 ? 'ascending' : 'descending') : 'none';
  }

  protected step(d: number) { this.page.update((p) => Math.min(this.pageCount() - 1, Math.max(0, p + d))); }

  // ---- editing ----

  protected toggleEdit() {
    this.editing.update((v) => !v);
    this.note.set({ k: this.editing() ? 'Editing is on. Change a cell and press Enter or move away to keep it.' : 'Editing is off.' });
  }

  /** Applies a change: remembers the old table for undo and marks the file as changed. */
  private apply(next: E.Table, message?: string) {
    const d = this.data();
    if (!d || (next.rows === d.rows && next.headers === d.headers)) return false;
    this.history.push(d);
    this.data.set({ ...d, headers: next.headers, rows: next.rows });
    this.dirty.set(true);
    this.historyTick.update((n) => n + 1);
    this.clampCol();
    this.clampPage();
    if (message) this.note.set({ k: message });
    return true;
  }

  private clampCol() {
    const n = this.data()?.headers.length ?? 1;
    if (this.col() >= n) this.col.set(n - 1);
  }

  private clampPage() {
    if (this.page() > this.pageCount() - 1) this.page.set(this.pageCount() - 1);
  }

  private table(): E.Table { const d = this.data()!; return { headers: d.headers, rows: d.rows }; }

  protected editCell(row: number, col: number, value: string) { this.apply(E.setCell(this.table(), row, col, value)); }
  protected renameCol(col: number, name: string) { this.apply(E.renameColumn(this.table(), col, name)); }
  protected addRow(at?: number) {
    const d = this.data()!;
    const i = at ?? d.rows.length;
    this.apply(E.insertRow(this.table(), i), 'Row added.');
    // Show the new row where it really is: clear the search and sort so it is not hidden or moved.
    this.query.set('');
    this.sort.set(null);
    this.page.set(Math.floor(i / PAGE_SIZE));
    this.focusRow(i);
  }

  /** Puts keyboard focus in the first cell of a data row (or the table if the row is gone), once it has been drawn. */
  private focusRow(i: number) {
    setTimeout(() => {
      const root = this.doc;
      const el = root.querySelector<HTMLElement>(`input[data-row="${i}"]`) ?? root.querySelector<HTMLElement>(`input[data-row="${Math.max(0, i - 1)}"]`) ?? root.querySelector<HTMLElement>('.table-wrap');
      el?.focus();
    });
  }
  protected dupRow(i: number) { this.apply(E.duplicateRow(this.table(), i), 'Row duplicated.'); }
  protected delRow(i: number) { this.apply(E.deleteRow(this.table(), i), 'Row deleted.'); this.focusRow(i); }
  protected addCol(offset: 0 | 1) { this.sort.set(null); this.apply(E.insertColumn(this.table(), this.col() + offset, this.i18n.t('New column')), 'Column added.'); if (offset) this.col.update((c) => c + 1); }
  protected delCol() {
    this.sort.set(null);
    if (this.data()!.headers.length <= 1) { this.note.set({ k: 'A table needs at least one column.' }); return; }
    this.apply(E.deleteColumn(this.table(), this.col()), 'Column deleted.');
  }
  protected moveCol(dir: -1 | 1) {
    this.sort.set(null);
    const to = this.col() + dir;
    if (this.apply(E.moveColumn(this.table(), this.col(), to), 'Column moved.')) this.col.set(to);
  }
  protected clean(kind: 'trim' | 'upper' | 'lower' | 'title' | 'fill') {
    const t = this.table(), c = this.col();
    const r = kind === 'trim' ? E.trimColumn(t, c) : kind === 'fill' ? E.fillEmpty(t, c, this.fillValue()) : E.caseColumn(t, c, kind);
    this.apply(r.table);
    this.note.set(r.changed ? { k: r.changed === 1 ? 'Changed {n} cell.' : 'Changed {n} cells.', p: { n: r.changed } } : { k: 'Nothing to change in this column.' });
  }
  protected dedupe() {
    const r = E.removeDuplicateRows(this.table());
    this.apply(r.table);
    this.note.set(r.removed ? { k: r.removed === 1 ? 'Removed {n} duplicate row.' : 'Removed {n} duplicate rows.', p: { n: r.removed } } : { k: 'No duplicate rows.' });
  }

  protected find() {
    try {
      const n = E.countMatches(this.table(), this.findText(), { regex: this.useRegex(), matchCase: this.matchCase() });
      this.note.set({ k: n === 1 ? '{n} cell contains a match.' : '{n} cells contain a match.', p: { n } });
    } catch (e) { this.note.set({ k: e instanceof Error ? e.message : 'Could not search.' }); }
  }
  protected replaceAllText() {
    try {
      const r = E.replaceAll(this.table(), this.findText(), this.replaceText(), { regex: this.useRegex(), matchCase: this.matchCase() });
      this.apply(r.table);
      this.note.set(r.cells ? { k: r.cells === 1 ? 'Replaced in {n} cell.' : 'Replaced in {n} cells.', p: { n: r.cells } } : { k: 'No matches.' });
    } catch (e) { this.note.set({ k: e instanceof Error ? e.message : 'Could not replace.' }); }
  }

  protected undo() {
    const d = this.data();
    const prev = d && this.history.undo(d);
    if (prev) { this.data.set(prev); this.sort.set(null); this.dirty.set(true); this.historyTick.update((n) => n + 1); this.clampCol(); this.clampPage(); this.note.set({ k: 'Undone.' }); }
  }
  protected redo() {
    const d = this.data();
    const next = d && this.history.redo(d);
    if (next) { this.data.set(next); this.sort.set(null); this.dirty.set(true); this.historyTick.update((n) => n + 1); this.clampCol(); this.clampPage(); this.note.set({ k: 'Redone.' }); }
  }

  /** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Y) for the table, except inside a text field where they undo typing. */
  protected onKey(ev: KeyboardEvent) {
    if (!this.editing()) return;
    const t = ev.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    if (this.keys.matches(ev, 'csv-undo')) { ev.preventDefault(); this.undo(); }
    else if (this.keys.matches(ev, 'csv-redo')) { ev.preventDefault(); this.redo(); }
  }

  /** Route guard: leaving the page throws the edits away, so ask first. */
  canLeave(): boolean {
    return !this.dirty() || !!this.doc.defaultView?.confirm(this.i18n.t('You have unsaved changes. Leave and discard them?'));
  }

  protected onUnload(ev: BeforeUnloadEvent) {
    if (this.dirty()) ev.preventDefault();
  }

  protected download() {
    const d = this.data();
    if (!d) return;
    const format = this.exportFormat();
    const text = E.serialize(this.table(), { format, delimiter: this.exportDelimiter(), newline: this.exportCrlf() ? '\r\n' : '\n', protectFormulas: this.protect() });
    const blob = new Blob([format === 'json' ? text : '﻿' + text], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const base = this.fileLabel().replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'table';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}-edited.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.tool.recordExport(format, blob.size);
    this.dirty.set(false);
    this.note.set({ k: 'Downloaded {name}.', p: { name: a.download } });
  }
}
