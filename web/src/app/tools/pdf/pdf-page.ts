import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { PdfToolService } from './pdf-tool.service';
import { parseRanges } from './page-ranges';
import { Rotation, formatBytes, outputName } from './pdf-job';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { buildZip, ZipError } from '../batch/zip';
import { ImageFormat, MAX_PAGES_PER_RUN, PageText, TEXT_FILE_NAME, ZIP_FILE_NAME, formatDocumentText, hasAnyText, imageName } from './pdf-text';

type Mode = 'merge' | 'split' | 'organize' | 'text';

interface Entry {
  key: number;
  file: File;
  pages: number;
}

interface Download {
  url: string;
  name: string;
  pages: number;
  size: number;
}

interface PageImageView {
  page: number;
  name: string;
  url: string;
  blob: Blob;
}

@Component({
  selector: 'app-pdf-page',
  providers: [PdfToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-page.html',
  styleUrl: './pdf-page.scss',
})
export class PdfPage {
  private readonly tool = inject(PdfToolService);
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);
  private nextKey = 1;

  protected readonly mode = signal<Mode>('merge');
  protected readonly entries = signal<Entry[]>([]);
  protected readonly splitSource = signal<Entry | null>(null);
  protected readonly rangeText = signal('');
  protected readonly rotation = signal<Rotation>(0);
  protected readonly reverse = signal(false);
  protected readonly rotations: readonly { id: Rotation; label: string }[] = [
    { id: 0, label: 'None' },
    { id: 90, label: '90° clockwise' },
    { id: 180, label: '180°' },
    { id: 270, label: '90° counter-clockwise' },
  ];
  protected readonly splitMode = signal<'separate' | 'single'>('separate');
  protected readonly downloads = signal<Download[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly dragging = signal(false);
  protected readonly bytes = formatBytes;

  protected readonly format = signal<ImageFormat>('png');
  protected readonly scale = signal(2);
  protected readonly scales: readonly number[] = [1, 2, 3];
  protected readonly maxPages = MAX_PAGES_PER_RUN;
  protected readonly progress = signal<{ n: number; total: number } | null>(null);
  protected readonly textPages = signal<PageText[] | null>(null);
  protected readonly images = signal<PageImageView[]>([]);
  protected readonly truncated = signal(false);
  protected readonly copied = signal(false);
  protected readonly fullText = computed(() => formatDocumentText(this.textPages() ?? []));
  protected readonly noText = computed(() => {
    const t = this.textPages();
    return t !== null && !hasAnyText(t);
  });
  private textUrl: string | null = null;
  protected readonly textHref = signal<string | null>(null);
  protected readonly textFileName = TEXT_FILE_NAME;
  protected readonly canRead = computed(() => !!this.splitSource() && !this.busy() && (this.rangeText().trim() === '' || this.parsed()?.ok === true));

  protected pagesLabel(n: number): string {
    return this.i18n.t(n === 1 ? '{n} page' : '{n} pages', { n });
  }

  protected filesLabel(n: number): string {
    return this.i18n.t(n === 1 ? '{n} file' : '{n} files', { n });
  }

  protected readonly totalPages = computed(() => this.entries().reduce((n, e) => n + e.pages, 0));
  protected readonly parsed = computed(() => {
    const src = this.splitSource();
    const text = this.rangeText();
    if (!src || text.trim() === '') return null;
    return parseRanges(text, src.pages);
  });
  protected readonly rangeError = computed(() => {
    const p = this.parsed();
    return p && !p.ok ? p.error : null;
  });
  protected readonly canMerge = computed(() => this.entries().length >= 2 && !this.busy());
  protected readonly canOrganize = computed(
    () => !!this.splitSource() && !this.busy() && (this.rangeText().trim() === '' || this.parsed()?.ok === true) && (this.rangeText().trim() !== '' || this.rotation() !== 0 || this.reverse()),
  );
  protected readonly canSplit = computed(() => this.parsed()?.ok === true && !this.busy());

  private abort?: AbortController;

  constructor() {
    const held = inject(FileHandoff).take('pdf');
    if (held) void this.addFiles(held);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.clearDownloads();
    });
  }

  protected setMode(m: Mode) {
    if (this.mode() === m) return;
    this.abort?.abort();
    this.busy.set(false);
    this.mode.set(m);
    this.error.set(null);
    this.clearDownloads();
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    void this.addFiles(files);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    void this.addFiles(Array.from(ev.dataTransfer?.files ?? []));
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  protected move(index: number, delta: number) {
    const list = [...this.entries()];
    const to = index + delta;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    this.entries.set(list);
    this.clearDownloads();
  }

  protected remove(index: number) {
    this.entries.update((l) => l.filter((_, i) => i !== index));
    this.clearDownloads();
  }

  protected clearSplit() {
    this.splitSource.set(null);
    this.rangeText.set('');
    this.rotation.set(0);
    this.reverse.set(false);
    this.error.set(null);
    this.clearDownloads();
  }

  protected setRanges(v: string) {
    this.rangeText.set(v);
    this.clearDownloads();
  }

  protected setSplitMode(m: 'separate' | 'single') {
    this.splitMode.set(m);
    this.clearDownloads();
  }

  private async addFiles(files: File[]) {
    if (files.length === 0) return;
    const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdfs.length === 0) {
      this.error.set(this.i18n.t('Only PDF files are supported.'));
      return;
    }
    const split = this.mode() !== 'merge';
    const chosen = split ? pdfs.slice(0, 1) : pdfs;
    this.error.set(null);
    this.clearDownloads();
    this.busy.set(true);
    const problems: string[] = [];
    try {
      for (const file of chosen) {
        try {
          const pages = await this.tool.pageCount(file);
          const entry = { key: this.nextKey++, file, pages };
          if (split) {
            this.splitSource.set(entry);
            this.rangeText.set('');
            this.rotation.set(0);
            this.reverse.set(false);
          } else {
            this.entries.update((l) => [...l, entry]);
          }
        } catch (e) {
          // The message never contains the file name; the position tells which one failed.
          problems.push(this.i18n.t(e instanceof Error ? e.message : 'Could not read this PDF.'));
        }
      }
    } finally {
      this.busy.set(false);
    }
    if (problems.length) {
      const skipped = chosen.length > 1 ? this.i18n.t('{n} of {total} files skipped.', { n: problems.length, total: chosen.length }) + ' ' : '';
      this.error.set(skipped + problems[0]);
    } else if (split && pdfs.length < files.length) {
      this.error.set(this.i18n.t('Only PDF files are supported.'));
    }
  }

  protected async merge() {
    if (!this.canMerge()) return;
    await this.run(async (signal) => {
      const out = await this.tool.merge(this.entries().map((e) => e.file), { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('merge', i, a.length) }));
    });
  }

  protected async split() {
    const p = this.parsed();
    const src = this.splitSource();
    if (!src || !p || !p.ok || this.busy()) return;
    await this.run(async (signal) => {
      const out = await this.tool.split(src.file, p.ranges, this.splitMode(), { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('split', i, a.length) }));
    });
  }

  protected setRotation(r: Rotation) {
    this.rotation.set(r);
    this.clearDownloads();
  }

  protected setReverse(v: boolean) {
    this.reverse.set(v);
    this.clearDownloads();
  }

  protected async organize() {
    const src = this.splitSource();
    const p = this.parsed();
    if (!src || !this.canOrganize()) return;
    const ranges = p && p.ok ? p.ranges : null;
    await this.run(async (signal) => {
      const out = await this.tool.organize(src.file, ranges, this.rotation(), this.reverse(), { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('organize', i, a.length) }));
    });
  }

  private async run(job: (signal: AbortSignal) => Promise<{ f: { bytes: Uint8Array<ArrayBuffer>; pages: number }; name: string }[]>) {
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.error.set(null);
    this.clearDownloads();
    try {
      const outs = await job(ctrl.signal);
      this.downloads.set(
        outs.map(({ f, name }) => ({
          url: URL.createObjectURL(new Blob([f.bytes], { type: 'application/pdf' })),
          name,
          pages: f.pages,
          size: f.bytes.byteLength,
        })),
      );
    } catch (e) {
      if (e instanceof ToolAbortedError) return;
      this.error.set(this.i18n.t(e instanceof Error ? e.message : 'Could not process these PDFs.'));
    } finally {
      if (this.abort === ctrl) this.busy.set(false);
    }
  }

  private clearDownloads() {
    this.downloads().forEach((d) => URL.revokeObjectURL(d.url));
    this.downloads.set([]);
    this.images().forEach((i) => URL.revokeObjectURL(i.url));
    this.images.set([]);
    if (this.textUrl) URL.revokeObjectURL(this.textUrl);
    this.textUrl = null;
    this.textHref.set(null);
    this.textPages.set(null);
    this.truncated.set(false);
    this.progress.set(null);
    this.copied.set(false);
  }

  protected setFormat(f: ImageFormat) {
    this.format.set(f);
    this.clearDownloads();
  }

  protected setScale(n: number) {
    this.scale.set(n);
    this.clearDownloads();
  }

  protected cancel() {
    this.abort?.abort();
  }

  private ranges() {
    const p = this.parsed();
    return p && p.ok ? p.ranges : null;
  }

  protected async extractText() {
    const src = this.splitSource();
    if (!src || !this.canRead()) return;
    await this.read(async (ctrl) => {
      const out = await this.tool.text(src.file, this.ranges(), { signal: ctrl.signal, onProgress: (done, total) => this.progress.set({ n: Math.min(done + 1, total), total }) });
      if (this.abort !== ctrl) return; // a newer run took over while this one was finishing
      this.textPages.set(out.pages);
      this.truncated.set(out.truncated);
      const url = URL.createObjectURL(new Blob([formatDocumentText(out.pages)], { type: 'text/plain;charset=utf-8' }));
      this.textUrl = url;
      this.textHref.set(url);
    });
  }

  protected async saveImages() {
    const src = this.splitSource();
    if (!src || !this.canRead()) return;
    await this.read(async (ctrl) => {
      const format = this.format();
      const out = await this.tool.images(src.file, this.ranges(), format, this.scale(), {
        signal: ctrl.signal,
        onProgress: (done, total) => this.progress.set({ n: Math.min(done + 1, total), total }),
        onImage: (img) => {
          if (this.abort !== ctrl) return;
          this.images.update((l) => [...l, { page: img.page, name: imageName(img.page, format), url: URL.createObjectURL(img.blob), blob: img.blob }]);
        },
      });
      if (this.abort !== ctrl) return;
      this.truncated.set(out.truncated);
    });
  }

  private async read(job: (ctrl: AbortController) => Promise<void>) {
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.error.set(null);
    this.clearDownloads();
    this.progress.set({ n: 1, total: 1 });
    try {
      await job(ctrl);
    } catch (e) {
      if (e instanceof ToolAbortedError) return;
      this.error.set(this.i18n.t(e instanceof Error ? e.message : 'Could not read this PDF.'));
    } finally {
      if (this.abort === ctrl) {
        this.busy.set(false);
        this.progress.set(null);
        // The button that was pressed is gone, so keyboard focus goes back to the actions.
        setTimeout(() => this.doc.querySelector<HTMLElement>('.acts .btn')?.focus());
      }
    }
  }

  protected async copyText() {
    try {
      await navigator.clipboard.writeText(this.fullText());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.error.set(this.i18n.t('Could not copy. Select the text and copy it by hand.'));
    }
  }

  protected async downloadZip() {
    const imgs = this.images();
    if (!imgs.length) return;
    try {
      const files = await Promise.all(imgs.map(async (i) => ({ name: i.name, data: new Uint8Array(await i.blob.arrayBuffer()) })));
      const url = URL.createObjectURL(buildZip(files));
      const a = document.createElement('a');
      a.href = url;
      a.download = ZIP_FILE_NAME;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      this.error.set(this.i18n.t(e instanceof ZipError ? e.message : 'Could not create the ZIP file.'));
    }
  }
}
