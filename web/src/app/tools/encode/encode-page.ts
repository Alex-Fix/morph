import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { SendTo } from '../../shared/send-to';
import { Handoff } from '../../core/handoff/handoff';
import { ResultOffer } from '../../core/extension/result-offer';
import { I18n } from '../../core/i18n/i18n.service';
import { convert, Direction, EncodeError, Kind } from './encode';

@Component({
  selector: 'app-encode-page',
  imports: [FullscreenToggle, FormsModule, SendTo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './encode-page.html',
  styleUrl: '../../shared/tool-page.scss',
})
export class EncodePage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);

  protected readonly kinds: readonly { id: Kind; label: string }[] = [
    { id: 'url', label: 'URL' },
    { id: 'html', label: 'HTML' },
    { id: 'unicode', label: 'Unicode' },
    { id: 'hex', label: 'Hex' },
  ];
  protected readonly kind = signal<Kind>('url');
  protected readonly dir = signal<Direction>('encode');
  protected readonly input = signal('');
  protected readonly copied = signal(false);

  constructor() {
    const h = this.handoff.take('encode');
    if (h) {
      this.input.set(h.text);
      // 'url-decode': what the picker suggests for text that is percent-encoded.
      if (h.mode === 'url-decode') { this.kind.set('url'); this.dir.set('decode'); }
    }
    inject(ResultOffer).offer('encode', () => { const r = this.result(); return r.error ? '' : r.text; });
  }

  protected readonly result = computed(() => {
    try {
      return { text: convert(this.kind(), this.dir(), this.input()), error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof EncodeError ? e.message : 'Something went wrong.' };
    }
  });

  protected swap() {
    const r = this.result();
    if (r.error) return;
    this.dir.set(this.dir() === 'encode' ? 'decode' : 'encode');
    this.input.set(r.text);
  }

  protected async copy() {
    await copyText(this.result().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'encode', converter: `${this.kind()}-${this.dir()}`, inputExt: 'txt', sizeBytes: this.input().length });
  }
}
