import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { ImageToolService } from './image-tool.service';
import {
  DEFAULT_QUALITY,
  FORMATS,
  ImageFormat,
  ImageResult,
  detectFormat,
  formatBytes,
  labelOf,
  outputName,
  supportsQuality,
} from './image-format';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';

interface Source {
  file: File;
  format: ImageFormat;
  url: string;
}

interface Output {
  result: ImageResult;
  url: string;
  name: string;
}

@Component({
  selector: 'app-image-page',
  providers: [ImageToolService],
  host: { '(document:paste)': 'onPaste($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-page.html',
  styleUrl: './image-page.scss',
})
export class ImagePage {
  protected readonly i18n = inject(I18n);
  private readonly tool = inject(ImageToolService);

  protected readonly source = signal<Source | null>(null);
  protected readonly output = signal<Output | null>(null);
  protected readonly target = signal<ImageFormat>('webp');
  protected readonly quality = signal(DEFAULT_QUALITY);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly dragging = signal(false);

  protected readonly label = labelOf;
  protected readonly bytes = formatBytes;
  protected readonly targets = computed(() => FORMATS.filter((f) => f !== this.source()?.format));
  protected readonly showQuality = computed(() => supportsQuality(this.target()));
  protected readonly qualityPct = computed(() => Math.round(this.quality() * 100));

  private abort?: AbortController;

  constructor() {
    const held = inject(FileHandoff).take('image');
    if (held) void this.load(held[0]);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.revoke();
    });
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.load(file);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file) void this.load(file);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  /** Ctrl/Cmd+V anywhere on the page opens an image from the clipboard. */
  protected onPaste(ev: ClipboardEvent) {
    const item = Array.from(ev.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!item) return;
    ev.preventDefault();
    void this.load(item);
  }

  protected setTarget(f: ImageFormat) {
    this.target.set(f);
    void this.convert();
  }

  protected setQuality(v: string) {
    this.quality.set(Number(v) / 100);
  }

  /** Re-encode when the slider is released, not on every tick. */
  protected commitQuality() {
    void this.convert();
  }

  private async load(file: File) {
    const format = detectFormat(file.type, file.name); // name used locally only, never sent
    if (!format) {
      this.error.set('Only PNG, JPEG and WebP images are supported.');
      return;
    }
    this.error.set(null);
    this.revoke();
    this.source.set({ file, format, url: URL.createObjectURL(file) });
    if (this.target() === format) this.target.set(FORMATS.find((f) => f !== format)!);
    await this.convert();
  }

  private async convert() {
    const src = this.source();
    if (!src) return;
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.error.set(null);
    try {
      const to = this.target();
      const result = await this.tool.convert(src.file, src.format, to, this.quality(), { signal: ctrl.signal });
      this.revokeOutput();
      this.output.set({ result, url: URL.createObjectURL(result.blob), name: outputName(src.file.name || 'pasted', to) });
    } catch (e) {
      if (e instanceof ToolAbortedError) return;
      this.revokeOutput();
      this.output.set(null);
      this.error.set(e instanceof Error ? e.message : 'Could not convert this image.');
    } finally {
      if (this.abort === ctrl) this.busy.set(false);
    }
  }

  private revokeOutput() {
    const o = this.output();
    if (o) URL.revokeObjectURL(o.url);
  }

  private revoke() {
    this.revokeOutput();
    const s = this.source();
    if (s) URL.revokeObjectURL(s.url);
  }
}
