import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { FIELDS, Field, Format, LoremUnit, MAX_ROWS, generate, lorem } from './testdata';

@Component({
  selector: 'app-testdata-tool',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './testdata-tool.html',
  styleUrl: './testdata-tool.scss',
})
export class TestDataTool {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  protected readonly fields = FIELDS;
  protected readonly maxRows = MAX_ROWS;
  protected readonly kind = signal<'records' | 'lorem'>('records');
  protected readonly chosen = signal<Field[]>(['name', 'email', 'phone', 'city']);
  protected readonly count = signal(5);
  protected readonly seed = signal(1);
  protected readonly format = signal<Format>('json');
  protected readonly unit = signal<LoremUnit>('paragraphs');
  protected readonly copied = signal(false);
  protected readonly output = computed(() =>
    this.kind() === 'lorem' ? lorem(this.unit(), this.count(), this.seed()) : generate(this.chosen(), this.count(), this.seed(), this.format()),
  );

  protected has(f: Field) { return this.chosen().includes(f); }
  protected toggle(f: Field, on: boolean) {
    this.chosen.update((c) => (on ? FIELDS.map((x) => x.id).filter((id) => id === f || c.includes(id)) : c.filter((x) => x !== f)));
  }
  protected reroll() { this.seed.set(Math.floor(Math.random() * 1_000_000)); }
  protected num(v: unknown) { return Number(v); }

  protected async copy() {
    await copyText(this.output());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'text', converter: 'data', inputExt: 'txt', sizeBytes: this.output().length });
  }
}
