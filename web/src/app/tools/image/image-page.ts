import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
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
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { ImageRule, ONLY_WEB_IMAGES, checkImage, firstImage, imageProblemText } from '../../core/files/image-check';
import { rejectedFileText } from '../../core/files/rejected-file';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

const RULE: ImageRule = { accepts: (f) => detectFormat(f.type, f.name) !== null, typeText: ONLY_WEB_IMAGES };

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
  imports: [FileDrop, ResultArea],
  providers: [ImageToolService],
  host: { '(document:paste)': 'onPaste($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-page.html',
  styleUrl: './image-page.scss',
})
export class ImagePage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly tool = inject(ImageToolService);

  protected readonly source = signal<Source | null>(null);
  protected readonly output = signal<Output | null>(null);
  protected readonly target = signal<ImageFormat>('webp');
  protected readonly quality = signal(DEFAULT_QUALITY);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly check = new FileCheck();

  protected readonly label = labelOf;
  protected readonly bytes = formatBytes;
  protected readonly name = computed(() => { const s = this.source(); return s && (s.file.name || this.i18n.t('Pasted image')); });
  protected readonly detail = computed(() => { const s = this.source(); return s ? `${labelOf(s.format)} · ${formatBytes(s.file.size)}` : ''; });
  protected readonly targets = computed(() => FORMATS.filter((f) => f !== this.source()?.format));
  protected readonly showQuality = computed(() => supportsQuality(this.target()));
  protected readonly qualityPct = computed(() => Math.round(this.quality() * 100));

  private abort?: AbortController;

  constructor() {
    const held = inject(FileHandoff).take('image');
    if (held) void this.load(held[0], false);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.revoke();
    });
  }

  protected onFiles(files: File[]) {
    // With several files the page stays at the line that says the others were left out; the result is only announced.
    void this.load(firstImage(files, RULE)!, files.length === 1);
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

  private async load(file: File, reveal = true) {
    this.view.start();
    this.rejected.set(null);
    const problem = await this.check.check(() => checkImage(file, RULE));
    if (problem === OVERTAKEN) return;
    if (problem) {
      this.rejected.set(rejectedFileText(this.i18n, file.name, imageProblemText(this.i18n, problem, RULE), this.source()?.file.name));
      this.view.error();
      return;
    }
    const format = detectFormat(file.type, file.name)!; // name used locally only, never sent
    this.revoke();
    this.output.set(null);
    this.source.set({ file, format, url: URL.createObjectURL(file) });
    if (this.target() === format) this.target.set(FORMATS.find((f) => f !== format)!);
    // Choosing the image is the main action here. A new format or quality leaves the focus on its control.
    if (!(await this.convert())) return;
    if (reveal) this.view.show();
    else this.view.announce();
  }

  /** True when this run made the picture on screen. */
  private async convert(): Promise<boolean> {
    const src = this.source();
    if (!src) return false;
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.error.set(null);
    try {
      const to = this.target();
      const result = await this.tool.convert(src.file, src.format, to, this.quality(), { signal: ctrl.signal });
      this.revokeOutput();
      this.output.set({ result, url: URL.createObjectURL(result.blob), name: outputName(src.file.name || 'pasted', to) });
      return true;
    } catch (e) {
      if (e instanceof ToolAbortedError) return false;
      this.revokeOutput();
      this.output.set(null);
      this.error.set(e instanceof Error ? e.message : 'Could not convert this image.');
      this.view.error();
      return false;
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
