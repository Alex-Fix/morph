import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { OFFLINE_BLOCK_TEXT, formatBytes } from '../../core/offline/offline';
import { OfflineService } from '../../core/offline/offline.service';
import { SpeechModelService } from '../../core/speech/speech-model.service';
import { TOOLS } from '../../core/tools/tool-registry';

/** Tools that need the large conversion engine (ffmpeg) saved before they work without a connection. */
const NEEDS_DOWNLOAD = new Set(['video', 'audio']);

@Component({
  selector: 'app-offline-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './offline-page.html',
  styleUrl: './offline-page.scss',
})
export class OfflinePage {
  protected readonly i18n = inject(I18n);
  protected readonly offline = inject(OfflineService);
  protected readonly speech = inject(SpeechModelService);
  protected readonly confirmClear = signal<'engine' | 'all' | null>(null);
  protected readonly size = formatBytes;
  protected readonly blockText = OFFLINE_BLOCK_TEXT;

  protected readonly tools = computed(() =>
    TOOLS.filter((t) => t.ready).map((t) => ({
      id: t.id,
      name: t.name,
      needs: NEEDS_DOWNLOAD.has(t.id),
      ok: !NEEDS_DOWNLOAD.has(t.id) || this.offline.heavyCached(),
    })));

  constructor() { void this.offline.refresh(); void this.speech.refresh(); }

  protected async removeModel(id: string): Promise<void> {
    await this.speech.remove(id);
    this.focus('sp');
  }

  protected readonly doc = inject(DOCUMENT);
  /** Pressing a button that then disappears would drop keyboard focus to the page, so it moves to a heading. */
  protected focus(id: string): void { setTimeout(() => this.doc.getElementById(id)?.focus()); }

  protected ask(scope: 'engine' | 'all'): void {
    this.confirmClear.set(scope);
    this.focus('cf');
  }

  protected async clear(scope: 'engine' | 'all'): Promise<void> {
    this.confirmClear.set(null);
    await this.offline.clear(scope);
    this.focus('cl');
  }

  protected async download(force = false): Promise<void> {
    await this.offline.makeAvailable(force);
    this.focus('dl');
  }
}
