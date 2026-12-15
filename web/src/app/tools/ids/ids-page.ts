import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { clampCount, generate, IdKind, MAX_COUNT, timeOf } from './ids';

@Component({
  selector: 'app-ids-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ids-page.html',
  styleUrl: '../../shared/tool-page.scss',
})
export class IdsPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);

  protected readonly kinds: readonly { id: IdKind; label: string }[] = [
    { id: 'uuid4', label: 'UUID v4' },
    { id: 'uuid7', label: 'UUID v7' },
    { id: 'ulid', label: 'ULID' },
  ];
  protected readonly maxCount = MAX_COUNT;
  protected readonly kind = signal<IdKind>('uuid4');
  protected readonly count = signal(5);
  protected readonly uppercase = signal(false);
  protected readonly hyphens = signal(true);
  protected readonly ids = signal<string[]>([]);
  protected readonly copied = signal(false);
  protected readonly text = computed(() => this.ids().join('\n'));
  protected readonly created = computed(() => {
    const first = this.ids()[0];
    return this.kind() !== 'uuid4' && first ? timeOf(first) : null;
  });

  constructor() {
    this.regenerate();
  }

  protected regenerate() {
    this.ids.set(generate({ kind: this.kind(), count: this.count(), uppercase: this.uppercase(), hyphens: this.hyphens() }));
    this.copied.set(false);
  }

  protected setKind(k: IdKind) {
    // ULIDs are canonically uppercase; UUIDs lowercase.
    if (k === 'ulid') this.uppercase.set(true);
    else if (this.kind() === 'ulid') this.uppercase.set(false);
    this.kind.set(k);
    this.regenerate();
  }

  protected setCount(n: number | null) {
    if (n === null || String(n) === '') return; // let the box be cleared while typing
    this.count.set(clampCount(Number(n)));
    this.regenerate();
  }

  protected setUppercase(v: boolean) {
    this.uppercase.set(v);
    this.regenerate();
  }

  protected setHyphens(v: boolean) {
    this.hyphens.set(v);
    this.regenerate();
  }

  protected async copy() {
    await copyText(this.text());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'ids', converter: this.kind(), inputExt: 'txt', sizeBytes: this.ids().length });
  }
}
