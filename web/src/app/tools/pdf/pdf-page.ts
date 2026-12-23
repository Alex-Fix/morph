import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { PdfToolService } from './pdf-tool.service';
import { parseRanges } from './page-ranges';
import { Rotation, formatBytes, outputName } from './pdf-job';
import { CompressLevel } from './pdf-compress';
import { RedactPanel, RedactRequest } from './redact-panel';
import { FormPanel, FormRequest } from './form-panel';
import { SignPanel, SignRequest } from './sign-panel';
import { PageItem, initialPlan, isChanged, keptPages, moveItem, rotateItem, toggleRemoved } from './page-plan';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { OCR_LANGUAGES, ocrLanguage } from '../../core/ocr/ocr-assets';
import { buildZip, ZipError } from '../../core/files/zip';
import { ImageFormat, MAX_PAGES_PER_RUN, PageText, TEXT_FILE_NAME, ZIP_FILE_NAME, formatDocumentText, hasAnyText, imageName } from './pdf-text';
import { followTab } from '../../core/search/follow-tab';
import { Tab } from '../../core/search/tabs';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'pdf'>;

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
  imports: [SignPanel, RedactPanel, FormPanel, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-page.html',
  styleUrl: './pdf-page.scss',
})
export class PdfPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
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
  protected readonly ocrLanguages = OCR_LANGUAGES;
  protected readonly ocrLang = signal(this.defaultOcrLang());
  protected readonly makeSearchable = signal(false);
  protected readonly searchableHref = signal<string | null>(null);
  private searchableUrl: string | null = null;
  protected readonly ocrSize = computed(() => formatBytes(ocrLanguage(this.ocrLang())?.bytes ?? 0));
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
  protected readonly searchableName = 'searchable.pdf';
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

  // Compress
  protected readonly level = signal<CompressLevel>('balanced');
  protected readonly levels: readonly { id: CompressLevel; label: string; hint: string }[] = [
    { id: 'light', label: 'Gentle', hint: 'Best quality. Pictures up to 2400 px.' },
    { id: 'balanced', label: 'Balanced', hint: 'Good for screens and e-mail. Pictures up to 1600 px.' },
    { id: 'strong', label: 'Strong', hint: 'Smallest file. Pictures up to 1100 px, lower quality.' },
  ];
  protected readonly compressInfo = signal<{ images: number; recoded: number; before: number; after: number } | null>(null);
  protected readonly saved = computed(() => {
    const c = this.compressInfo();
    return c && c.before > 0 ? Math.round((1 - c.after / c.before) * 100) : 0;
  });

  // Arrange: a card per page with a preview, in the order they will be saved.
  protected readonly plan = signal<PageItem[]>([]);
  protected readonly thumbs = signal<Record<number, string>>({});
  protected readonly dragFrom = signal<number | null>(null);
  protected readonly arrangeNote = signal('');
  protected readonly moveNote = signal('');
  private readonly injector = inject(Injector);
  private thumbAbort?: AbortController;
  protected readonly kept = computed(() => keptPages(this.plan()).length);
  protected readonly canArrange = computed(() => this.plan().length > 0 && this.kept() > 0 && isChanged(this.plan()) && !this.busy());

  constructor() {
    const held = inject(FileHandoff).take('pdf');
    if (held) void this.addFiles(held);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.stopArrange();
      this.clearDownloads();
    });
    followTab('pdf', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    if (this.mode() === m) return;
    this.abort?.abort();
    this.busy.set(false);
    const wasArrange = this.mode() === 'arrange';
    this.mode.set(m);
    this.error.set(null);
    this.clearDownloads();
    if (wasArrange) this.stopArrange();
    const src = this.splitSource();
    if (m === 'arrange' && src) void this.startArrange(src);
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
    this.stopArrange();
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
            if (this.mode() === 'arrange' && pages > MAX_PAGES_PER_RUN) {
              problems.push(this.i18n.t('Arrange works with PDFs of up to {n} pages. Use Pages with ranges for a longer one.', { n: MAX_PAGES_PER_RUN }));
              continue;
            }
            this.stopArrange();
            this.splitSource.set(entry);
            this.rangeText.set('');
            this.rotation.set(0);
            this.reverse.set(false);
            if (this.mode() === 'arrange') void this.startArrange(entry);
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

  private async startArrange(src: Entry) {
    this.stopArrange();
    if (src.pages > MAX_PAGES_PER_RUN) {
      this.error.set(this.i18n.t('Arrange works with PDFs of up to {n} pages. Use Pages with ranges for a longer one.', { n: MAX_PAGES_PER_RUN }));
      return;
    }
    this.plan.set(initialPlan(src.pages));
    const ctrl = (this.thumbAbort = new AbortController());
    try {
      await this.tool.thumbnails(src.file, (page, blob) => {
        if (this.thumbAbort !== ctrl) return;
        this.thumbs.update((t) => ({ ...t, [page - 1]: URL.createObjectURL(blob) }));
      }, ctrl.signal);
    } catch (e) {
      // Previews are a convenience: the pages can still be arranged by number.
      if (!(e instanceof ToolAbortedError) && this.thumbAbort === ctrl) this.arrangeNote.set(this.i18n.t('Previews could not be drawn. You can still arrange the pages by number.'));
    }
  }

  private stopArrange() {
    this.thumbAbort?.abort();
    this.thumbAbort = undefined;
    Object.values(this.thumbs()).forEach((u) => URL.revokeObjectURL(u));
    this.thumbs.set({});
    this.plan.set([]);
    this.dragFrom.set(null);
    this.arrangeNote.set('');
    this.moveNote.set('');
  }

  protected rotatePage(i: number, delta: 90 | -90) {
    this.plan.update((p) => rotateItem(p, i, delta));
    this.clearDownloads();
  }

  protected toggleRemove(i: number) {
    this.plan.update((p) => toggleRemoved(p, i));
    this.clearDownloads();
  }

  /** Moves a card. With `key` set (a button was used) keyboard focus follows the card to its new place. */
  protected movePage(from: number, to: number, key?: 'l' | 'r') {
    const target = Math.max(0, Math.min(this.plan().length - 1, to));
    if (target === from) return;
    this.plan.update((p) => moveItem(p, from, to));
    this.clearDownloads();
    this.moveNote.set(this.i18n.t('Page {n} moved to position {pos} of {total}', { n: this.plan()[target].index + 1, pos: target + 1, total: this.plan().length }));
    if (key) {
      const id = this.plan()[target].index;
      afterNextRender(() => {
        const same = this.doc.getElementById(`pg-${id}-${key}`) as HTMLButtonElement | null;
        // At the start or end that button is disabled, so the other direction takes the focus.
        (same && !same.disabled ? same : this.doc.getElementById(`pg-${id}-${key === 'l' ? 'r' : 'l'}`))?.focus();
      }, { injector: this.injector });
    }
  }

  protected onCardDragStart(i: number, ev: DragEvent) {
    this.dragFrom.set(i);
    ev.dataTransfer?.setData('text/plain', String(i)); // Firefox needs data to start a drag
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  }

  /** Only a card being dragged here may be dropped; text or files from outside are refused. */
  protected onCardDragOver(ev: DragEvent) {
    if (this.dragFrom() === null) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
  }

  protected onCardDrop(to: number, ev: DragEvent) {
    ev.preventDefault();
    const from = this.dragFrom();
    this.dragFrom.set(null);
    if (from !== null) this.movePage(from, to);
  }

  protected pageLabel(item: PageItem): string {
    return this.i18n.t('Page {n}', { n: item.index + 1 });
  }

  protected async arrange() {
    const src = this.splitSource();
    if (!src || !this.canArrange()) return;
    await this.run(async (signal) => {
      const out = await this.tool.arrange(src.file, keptPages(this.plan()), { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('arrange', i, a.length) }));
    });
  }

  protected setLevel(l: CompressLevel) {
    this.level.set(l);
    this.clearDownloads();
  }

  protected async compress() {
    const src = this.splitSource();
    if (!src || this.busy()) return;
    await this.run(async (signal) => {
      const out = await this.tool.compress(src.file, this.level(), { signal });
      const info = out.compress;
      if (info) this.compressInfo.set({ images: info.images, recoded: info.recoded, before: info.inputBytes, after: out.files[0].bytes.byteLength });
      return out.files.map((f, i, a) => ({ f, name: outputName('compress', i, a.length) }));
    });
  }

  protected async sign(req: SignRequest) {
    const src = this.splitSource();
    if (!src || this.busy()) return;
    await this.run(async (signal) => {
      const out = await this.tool.sign(src.file, req.png, req.placements, { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('sign', i, a.length) }));
    });
  }

  protected async redact(req: RedactRequest) {
    const src = this.splitSource();
    if (!src || this.busy()) return;
    await this.run(async (signal) => {
      const out = await this.tool.redact(src.file, req.boxes, { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('redact', i, a.length) }));
    });
  }

  protected async fill(req: FormRequest) {
    const src = this.splitSource();
    if (!src || this.busy()) return;
    await this.run(async (signal) => {
      const out = await this.tool.fillForm(src.file, req.values, req.flatten, { signal });
      return out.files.map((f, i, a) => ({ f, name: outputName('fill', i, a.length) }));
    });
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
    this.view.start();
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
      this.view.show();
    } catch (e) {
      if (e instanceof ToolAbortedError) return;
      const detail = e instanceof ToolError ? e.detail : undefined;
      const text = this.i18n.t(e instanceof Error ? e.message : 'Could not process these PDFs.');
      this.error.set(detail ? `${text} ${this.i18n.t('Field: {name}', { name: detail })}` : text);
      this.view.error();
    } finally {
      if (this.abort === ctrl) this.busy.set(false);
    }
  }

  protected clearDownloads() {
    this.downloads().forEach((d) => URL.revokeObjectURL(d.url));
    this.downloads.set([]);
    this.images().forEach((i) => URL.revokeObjectURL(i.url));
    this.images.set([]);
    if (this.textUrl) URL.revokeObjectURL(this.textUrl);
    this.textUrl = null;
    this.textHref.set(null);
    if (this.searchableUrl) URL.revokeObjectURL(this.searchableUrl);
    this.searchableUrl = null;
    this.searchableHref.set(null);
    this.textPages.set(null);
    this.truncated.set(false);
    this.progress.set(null);
    this.copied.set(false);
    this.compressInfo.set(null);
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

  protected async scanText() {
    const src = this.splitSource();
    if (!src || !this.canRead()) return;
    await this.read(async (ctrl) => {
      const out = await this.tool.ocr(src.file, this.ranges(), this.ocrLang(), { signal: ctrl.signal, searchable: this.makeSearchable(), onProgress: (done, total) => this.progress.set({ n: Math.min(done + 1, total), total }) });
      if (this.abort !== ctrl) return;
      if (out.searchable) {
        this.searchableUrl = URL.createObjectURL(new Blob([out.searchable], { type: 'application/pdf' }));
        this.searchableHref.set(this.searchableUrl);
      }
      this.textPages.set(out.pages);
      this.truncated.set(out.truncated);
      const url = URL.createObjectURL(new Blob([formatDocumentText(out.pages)], { type: 'text/plain;charset=utf-8' }));
      this.textUrl = url;
      this.textHref.set(url);
    });
  }

  /** The OCR language that matches the interface language, or English. */
  private defaultOcrLang(): string {
    const code = ({ pl: 'pol', uk: 'ukr', de: 'deu', es: 'spa', fr: 'fra', pt: 'por', it: 'ita', tr: 'tur' } as Record<string, string>)[this.i18n.lang()];
    return code ?? 'eng';
  }

  protected setSearchable(on: boolean) { this.makeSearchable.set(on); }

  protected setOcrLang(code: string) {
    if (ocrLanguage(code)) this.ocrLang.set(code);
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
    this.view.start();
    this.abort?.abort();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.error.set(null);
    this.clearDownloads();
    this.progress.set({ n: 1, total: 1 });
    let done = false;
    try {
      await job(ctrl);
      done = true;
    } catch (e) {
      if (e instanceof ToolAbortedError) return;
      this.error.set(this.i18n.t(e instanceof Error ? e.message : 'Could not read this PDF.'));
      this.view.error();
    } finally {
      if (this.abort === ctrl) {
        this.busy.set(false);
        this.progress.set(null);
        if (done) this.view.show();
        // The button that was pressed is gone, so without a result keyboard focus goes back to the actions.
        // A person who went on to something else keeps the focus there.
        else setTimeout(() => {
          const active = this.doc.activeElement;
          const next = this.doc.querySelector<HTMLElement>('.acts .btn');
          if (!active || active.contains(next)) next?.focus({ preventScroll: true });
        });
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
