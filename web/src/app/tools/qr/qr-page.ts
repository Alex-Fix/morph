import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { I18n } from '../../core/i18n/i18n.service';
import { Handoff } from '../../core/handoff/handoff';
import { QrToolService } from './qr-tool.service';
import { buildQr, drawQr, QR_LEVELS, QrLevel, QrMatrix, toSvg } from './qr-format';

/** The longest part of the text that is read out. */
export const ARRIVED_MAX = 200;
/** How long after the first render the announcement is filled in. */
export const ANNOUNCE_DELAY_MS = 250;

@Component({
  selector: 'app-qr-page',
  imports: [FormsModule],
  providers: [QrToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qr-page.html',
  styleUrl: './qr-page.scss',
})
export class QrPage {
  private readonly tool = inject(QrToolService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly levels = QR_LEVELS;
  protected readonly text = signal('https://example.com');
  protected readonly level = signal<QrLevel>('M');

  /**
   * Read out politely once, when text came from another tool or the browser extension (a page or link address) and a code
   * was made: the code appears without the person typing anything. It is set after the first render (a live region that
   * enters the page already filled is often not read) and cleared on the first edit.
   */
  protected readonly arrived = signal('');

  constructor() {
    const h = this.handoff.take('qr');
    if (h) {
      this.text.set(h.text);
      // After the first render, and a moment later still: the empty region has to be in the page (and seen by the screen reader) before it is filled.
      afterNextRender(() => {
        this.timer = setTimeout(() => {
          if (this.result().matrix) this.arrived.set(h.text.length > ARRIVED_MAX ? h.text.slice(0, ARRIVED_MAX) + '…' : h.text);
        }, ANNOUNCE_DELAY_MS);
      });
      inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    }
  }

  private timer: ReturnType<typeof setTimeout> | undefined;

  protected setText(v: string) {
    clearTimeout(this.timer);
    this.text.set(v);
    this.arrived.set('');
  }

  /** The text is a web address with a user name or password in it: said once, plainly. Nothing is removed. */
  protected readonly hasCredentials = computed(() => {
    const t = this.text().trim();
    if (!/^https?:\/\//i.test(t)) return false;
    try {
      const u = new URL(t);
      return u.username !== '' || u.password !== '';
    } catch {
      return false;
    }
  });

  private readonly result = computed<{ matrix: QrMatrix | null; error: string | null }>(() => {
    try {
      return { matrix: buildQr(this.text(), this.level()), error: null };
    } catch (e) {
      return { matrix: null, error: e instanceof ToolError ? e.message : 'Could not make a QR code.' };
    }
  });
  protected readonly error = computed(() => this.result().error);
  /** Inline preview. Built from our own SVG string, never from user markup. */
  protected readonly previewUrl = computed(() => {
    const m = this.result().matrix;
    return m ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(toSvg(m)) : null;
  });

  protected setLevel(v: string) {
    this.level.set(v as QrLevel);
  }

  protected saveSvg() {
    const m = this.result().matrix;
    if (!m) return;
    this.download(new Blob([toSvg(m)], { type: 'image/svg+xml' }), 'qr.svg');
    this.tool.recordSave('svg', new TextEncoder().encode(this.text()).length);
  }

  protected savePng() {
    const m = this.result().matrix;
    if (!m) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawQr(ctx, m, Math.max(4, Math.ceil(1024 / (m.size + 8))));
    canvas.toBlob((blob) => {
      if (!blob) return;
      this.download(blob, 'qr.png');
      this.tool.recordSave('png', new TextEncoder().encode(this.text()).length);
    }, 'image/png');
  }

  private download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
