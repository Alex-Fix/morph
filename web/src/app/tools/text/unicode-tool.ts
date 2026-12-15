import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { cleanInvisible, hiddenMask, inspect, mixedScripts, normalizations, revealInvisible } from './unicode';

@Component({
  selector: 'app-unicode-tool',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unicode-tool.html',
  styleUrl: './unicode-tool.scss',
})
export class UnicodeTool {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  protected readonly text = signal('Caf\u00e9 \u200bna\u00efve \u2014 \ufb01ne\u00a0\u202ex');
  protected readonly copied = signal('');
  protected readonly info = computed(() => inspect(this.text()));
  protected readonly invisibleCount = computed(() => hiddenMask(this.text()).filter(Boolean).length);
  protected readonly mixed = computed(() => mixedScripts(this.text()));
  protected readonly norms = computed(() => normalizations(this.text()));
  protected readonly revealed = computed(() => revealInvisible(this.text()));

  protected async copy(id: string, value: string) {
    await copyText(value);
    this.copied.set(id);
    setTimeout(() => this.copied.set(''), 1500);
    void this.stats.record({ tool: 'text', converter: 'unicode', inputExt: 'txt', sizeBytes: value.length });
  }

  protected clean() { this.text.set(cleanInvisible(this.text())); }
}
