import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { Cell, LIMITS } from './sqlite-model';
import { blobPreview, cellText, isEditable } from './sqlite-values';

export interface GridSort { column: string; dir: 'asc' | 'desc' }
export interface CellView { text: string; kind: 'null' | 'text' | 'num' | 'blob'; more: boolean; open: boolean; note: string }

/** A read-only table of values. Every value is shown with interpolation only (never as HTML); long text is cut with "Show more" and blobs show a hex preview. */
@Component({
  selector: 'app-sqlite-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sqlite-grid.html',
  styleUrl: './sqlite-grid.scss',
})
export class SqliteGrid {
  protected readonly i18n = inject(I18n);
  readonly label = input.required<string>();
  readonly columns = input.required<readonly string[]>();
  readonly rows = input.required<readonly (readonly Cell[])[]>();
  /** Number shown for the first row (rows of page 2 start at 101). */
  readonly firstRow = input(1);
  readonly sort = input<GridSort | null>(null);
  readonly sortable = input(false);
  readonly editable = input(false);
  readonly sortChange = output<string>();
  readonly edit = output<{ row: number; col: number }>();
  readonly remove = output<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly indexes = computed(() => this.rows().map((_, i) => i));

  constructor() {
    effect(() => {
      this.rows();
      untracked(() => this.expanded.set(new Set()));
    });
  }

  /** Focus the edit button of one cell (after the editor closes). */
  focusCell(row: number, col: number): void {
    this.host.nativeElement.querySelector<HTMLElement>(`button.cell[data-r="${row}"][data-c="${col}"]`)?.focus();
  }

  protected ariaSort(col: string): 'ascending' | 'descending' | 'none' {
    const s = this.sort();
    return s?.column === col ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  protected arrow(col: string): string {
    const s = this.sort();
    return s?.column === col ? (s.dir === 'asc' ? ' ▲' : ' ▼') : '';
  }

  protected canEdit(c: Cell): boolean {
    return this.editable() && isEditable(c);
  }

  protected toggle(r: number, c: number) {
    const key = `${r}:${c}`;
    this.expanded.update((s) => {
      const n = new Set(s);
      if (!n.delete(key)) n.add(key);
      return n;
    });
  }

  protected view(cell: Cell, r: number, c: number): CellView {
    const open = this.expanded().has(`${r}:${c}`);
    if (cell === null) return { text: 'NULL', kind: 'null', more: false, open: false, note: '' };
    if (typeof cell === 'number') return { text: String(cell), kind: 'num', more: false, open: false, note: '' };
    if (typeof cell === 'string') return this.textView(cell, cell.length, open);
    if (cell.t === 'big') return { text: cell.v, kind: 'num', more: false, open: false, note: '' };
    if (cell.t === 'blob') return { text: blobPreview(cell.hex, cell.size), kind: 'blob', more: false, open: false, note: this.i18n.t('BLOB, {n} bytes', { n: cell.size }) };
    return this.textView(cell.head, cell.length, open);
  }

  private textView(text: string, length: number, open: boolean): CellView {
    const long = length > LIMITS.previewChars;
    if (!long) return { text, kind: 'text', more: false, open: false, note: '' };
    if (!open) return { text: text.slice(0, LIMITS.previewChars) + '…', kind: 'text', more: true, open: false, note: '' };
    const cut = length > text.length;
    return { text, kind: 'text', more: true, open: true, note: cut ? this.i18n.t('The first {n} of {total} characters are shown.', { n: text.length, total: length }) : '' };
  }

  protected plain(cell: Cell): string {
    return cellText(cell);
  }
}
