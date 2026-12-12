import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CsvToolService } from '../application/csv-tool.service';
import { CsvResult } from '../domain/csv-parse';

const PAGE_SIZE = 100;
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

@Component({
  selector: 'app-csv-page',
  providers: [CsvToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csv-page.html',
  styleUrl: './csv-page.scss',
})
export class CsvPage {
  private readonly tool = inject(CsvToolService);

  protected readonly data = signal<CsvResult | null>(null);
  protected readonly fileLabel = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly dragging = signal(false);
  protected readonly query = signal('');
  protected readonly sort = signal<{ col: number; dir: 1 | -1 } | null>(null);
  protected readonly page = signal(0);

  protected readonly filtered = computed(() => {
    const d = this.data();
    if (!d) return [];
    const q = this.query().trim().toLowerCase();
    let rows = q ? d.rows.filter((r) => r.some((c) => c.toLowerCase().includes(q))) : d.rows;
    const s = this.sort();
    if (s) rows = [...rows].sort((a, b) => collator.compare(a[s.col] ?? '', b[s.col] ?? '') * s.dir);
    return rows;
  });
  protected readonly pageRows = computed(() => this.filtered().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / PAGE_SIZE)));
  protected readonly firstRow = computed(() => (this.filtered().length === 0 ? 0 : this.page() * PAGE_SIZE + 1));
  protected readonly lastRow = computed(() => Math.min(this.filtered().length, (this.page() + 1) * PAGE_SIZE));

  protected async onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.load(file);
  }

  protected async onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file) await this.load(file);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  private async load(file: File) {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.data.set(await this.tool.open(file));
      this.fileLabel.set(file.name); // shown to the user only, never sent
      this.query.set('');
      this.sort.set(null);
      this.page.set(0);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not open this file.');
    } finally {
      this.busy.set(false);
    }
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
}
