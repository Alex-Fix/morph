import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { imageExtensionOf } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { ExifItem, readExif } from './exif';
import { EXT, OutFormat, PageSize, PhotoError, baseName, fileName, formatBytes, limitPixels, targetSize } from './photo';
import { decode, reencode } from './canvas';
import { imagesToPdf } from './images-to-pdf';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { OCR_LANGUAGES, ocrLanguage } from '../../core/ocr/ocr-assets';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { ANY_IMAGE, ImageProblem, ImageRule, checkImage, checkImageFile, firstImage, imageProblemText } from '../../core/files/image-check';
import { RejectedFile, rejectedFileText, rejectedFilesText } from '../../core/files/rejected-file';
import { MAX_OCR_BYTES, OCR_IMAGE, defaultOcrLanguage, ocrTextName, textRows } from './ocr-image';
import { recognizeImage } from './ocr-image-run';
import { followTab } from '../../core/search/follow-tab';
import { Tab, knownTab, tabList } from '../../core/search/tabs';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'photo'>;

interface Result {
  url: string;
  name: string;
  size: number;
  detail: string;
  /** The settings this result was made with; it is hidden once they change. */
  key: string;
}

const MAX_FILES = 50;

@Component({
  selector: 'app-photo-page',
  imports: [FormsModule, FileDrop, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-page.html',
  styleUrl: './photo-page.scss',
  host: { '(window:paste)': 'onPaste($event)' },
})
export class PhotoPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  private readonly fileDrop = viewChild.required(FileDrop);
  private readonly doc = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly stats = inject(StatsService);
  protected readonly i18n = inject(I18n);

  protected readonly modes = tabList('photo');
  protected readonly formats: readonly { id: OutFormat; label: string }[] = [
    { id: 'jpeg', label: 'JPEG' },
    { id: 'webp', label: 'WebP' },
    { id: 'png', label: 'PNG' },
  ];
  protected readonly sizes: readonly { id: PageSize; label: string }[] = [
    { id: 'fit', label: 'Same as image' },
    { id: 'a4', label: 'A4' },
    { id: 'letter', label: 'US Letter' },
  ];
  protected readonly bytes = formatBytes;
  protected readonly ocrMax = formatBytes(MAX_OCR_BYTES);

  protected readonly mode = signal<Mode>('resize');
  protected readonly files = signal<File[]>([]);
  protected readonly width = signal<number | null>(null);
  protected readonly height = signal<number | null>(null);
  protected readonly keepRatio = signal(true);
  protected readonly format = signal<OutFormat>('jpeg');
  protected readonly quality = signal(80);
  protected readonly pageSize = signal<PageSize>('fit');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly results = signal<Result[]>([]);
  protected readonly note = signal<string | null>(null);
  protected readonly progress = signal<string | null>(null);

  protected readonly ocrLanguages = OCR_LANGUAGES;
  protected readonly ocrLang = signal(defaultOcrLanguage(this.i18n.lang()));
  protected readonly ocrSize = computed(() => formatBytes(ocrLanguage(this.ocrLang())?.bytes ?? 0));
  /** The recognised text (null: nothing read yet) and the file name used to save it. */
  protected readonly ocrText = signal<string | null>(null);
  protected readonly ocrHref = signal<string | null>(null);
  protected readonly ocrName = signal('image-text.txt');
  /** As tall as the text, within reason. Long lines wrap, so they count for more than one row. */
  protected readonly ocrRows = computed(() => textRows(this.ocrText() ?? ''));
  protected readonly check = new FileCheck();
  /** The chosen files that are being tried out. */
  private pending: File[] = [];
  /** Which of the last chosen files were not opened, and why. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly name = computed(() => {
    const files = this.files();
    if (!files.length) return null;
    if (this.multiple()) return this.i18n.t(files.length === 1 ? '{n} image' : '{n} images', { n: files.length });
    return files[0].name || this.i18n.t('Pasted image');
  });
  protected readonly total = computed(() => this.files().reduce((sum, f) => sum + f.size, 0));
  protected readonly copied = signal(false);
  private ocrAbort: AbortController | null = null;
  private copyTimer: ReturnType<typeof setTimeout> | undefined;
  private runId = 0;
  private readonly settingsKey = computed(() =>
    JSON.stringify([this.mode(), this.files().map((f) => [f.name, f.size, f.lastModified]), this.width(), this.height(), this.keepRatio(), this.format(), this.quality(), this.pageSize()]),
  );
  protected readonly shown = computed(() => this.results().filter((r) => r.key === this.settingsKey()));
  protected readonly multiple = computed(() => this.mode() === 'pdf');
  /** A small picture of the image in hand (only where one image is used). Null when the browser cannot show it. */
  protected readonly thumb = signal<string | null>(null);
  protected readonly lossy = computed(() => this.format() !== 'png');

  /** What the first photo hides, shown in "Remove metadata" so people see what they are removing. */
  protected readonly hidden = signal<{ state: 'idle' | 'reading' | 'done'; items: ExifItem[] }>({ state: 'idle', items: [] });
  private hiddenRun = 0;

  constructor() {
    const held = inject(FileHandoff).takeWithMode('photo');
    if (held) {
      // Before the files: only "Images to PDF" takes more than one.
      const tab = knownTab('photo', held.mode);
      if (tab) this.setMode(tab);
      this.add(held.files);
    }
    inject(DestroyRef).onDestroy(() => {
      this.ocrAbort?.abort();
      clearTimeout(this.copyTimer);
      this.clearResults();
      this.dropThumb();
    });
    effect(() => {
      const file = this.multiple() ? undefined : this.files()[0];
      untracked(() => {
        this.dropThumb();
        if (file) this.thumb.set((this.thumbUrl = URL.createObjectURL(file)));
      });
    });
    effect(() => {
      const file = this.mode() === 'strip' ? this.files()[0] : undefined;
      void this.readHidden(file);
    });
    followTab('photo', (tab) => this.setMode(tab));
  }

  private thumbUrl: string | null = null;

  private dropThumb() {
    if (this.thumbUrl) URL.revokeObjectURL(this.thumbUrl);
    this.thumbUrl = null;
    this.thumb.set(null);
  }

  private async readHidden(file: File | undefined) {
    const run = ++this.hiddenRun;
    if (!file) { this.hidden.set({ state: 'idle', items: [] }); return; }
    this.hidden.set({ state: 'reading', items: [] });
    let items: ExifItem[] = [];
    try {
      // EXIF, XMP and IPTC sit in segments at the start of a JPEG; the first 1 MB covers them, even after a large color profile.
      items = readExif(await file.slice(0, 1048576).arrayBuffer()).items;
    } catch {
      items = [];
    }
    if (run === this.hiddenRun) this.hidden.set({ state: 'done', items });
  }

  /** Stops trying out files and returns them. */
  private stopCheck(): File[] {
    const files = this.pending;
    this.pending = [];
    this.check.cancel();
    return files;
  }

  protected setMode(m: Mode) {
    this.cancelOcr();
    const waiting = this.stopCheck();
    this.mode.set(m);
    this.clearResults();
    this.error.set(null);
    this.rejected.set(null);
    if (m !== 'pdf' && this.files().length > 1) this.files.set(this.files().slice(0, 1));
    // What was being tried out comes along to the other tab, which may take other images.
    if (waiting.length) void this.add(waiting);
  }

  protected onPaste(ev: ClipboardEvent) {
    if (this.mode() !== 'ocr') return;
    const target = ev.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const items = Array.from(ev.clipboardData?.files ?? []);
    if (items.length === 0 || this.busy()) return;
    ev.preventDefault();
    void this.add(items);
  }

  private get rule(): ImageRule { return this.mode() === 'ocr' ? OCR_IMAGE : ANY_IMAGE; }

  protected async add(list: File[]) {
    if (list.length === 0 || this.busy()) return;
    this.view.start();
    this.rejected.set(null);
    this.note.set(null);
    if (this.multiple()) return this.addAll(list);
    const rule = this.rule;
    const file = firstImage(list, rule)!;
    this.pending = [file];
    const problem = await this.check.check(() => checkImage(file, rule));
    if (problem === OVERTAKEN) return;
    this.pending = [];
    if (problem) return this.refuse(file, problem);
    this.view.cancel(); // the picture is only open; the main button makes the result
    this.error.set(null);
    this.clearResults();
    this.files.set([file]);
  }

  /** The good images join the list, in the order they were chosen. A second choice while the first is tried out adds to it. */
  private async addAll(list: File[]) {
    const all = (this.pending = [...this.pending, ...list]);
    const tried = await this.check.check(async () => {
      const good: File[] = [];
      const bad: RejectedFile[] = [];
      let full = false;
      for (const file of all) {
        if (this.pending !== all) break; // a newer choice starts again with these
        if ((full = this.files().length + good.length >= MAX_FILES)) break;
        const problem = await checkImage(file, ANY_IMAGE); // one at a time: fifty decoded photos do not fit in a phone
        if (problem) bad.push({ name: file.name, reason: imageProblemText(this.i18n, problem, ANY_IMAGE) });
        else good.push(file);
      }
      return { good, bad, full };
    });
    if (tried === OVERTAKEN) return;
    this.pending = [];
    if (tried.full) this.note.set(this.i18n.t('Only the first {max} images are used.', { max: MAX_FILES }));
    this.rejected.set(rejectedFilesText(this.i18n, tried.bad));
    if (tried.bad.length) this.view.error();
    else this.view.cancel();
    if (tried.good.length === 0) return;
    this.error.set(null);
    this.clearResults();
    this.files.update((f) => [...f, ...tried.good]);
  }

  private refuse(file: File, problem: ImageProblem) {
    this.rejected.set(rejectedFileText(this.i18n, file.name, imageProblemText(this.i18n, problem, this.rule), this.files()[0]?.name));
    this.view.error();
  }

  protected setOcrLang(code: string) {
    if (!ocrLanguage(code) || this.busy()) return;
    this.ocrLang.set(code);
    this.clearResults();
  }

  protected cancelOcr() {
    this.ocrAbort?.abort();
  }

  protected async readText() {
    const file = this.files()[0];
    if (!file || this.busy() || this.check.running()) return;
    this.view.start();
    // An image taken over from another tab may be of a kind that is not read here.
    const problem = checkImageFile(file, OCR_IMAGE);
    if (problem) {
      this.error.set(imageProblemText(this.i18n, problem, OCR_IMAGE));
      this.view.error();
      return;
    }
    const ctrl = new AbortController();
    this.ocrAbort = ctrl;
    this.busy.set(true);
    this.error.set(null);
    this.clearResults();
    const base = { tool: 'photo', converter: 'ocr', inputExt: imageExtensionOf(file.name), outputExt: 'txt', sizeBytes: file.size };
    try {
      const text = await recognizeImage(file, this.ocrLang(), ctrl.signal);
      if (ctrl.signal.aborted) return;
      void this.stats.record(base);
      this.ocrText.set(text ?? '');
      if (text) {
        this.ocrName.set(ocrTextName(file.name));
        this.ocrHref.set(URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })));
      }
      this.view.show();
    } catch (e) {
      if (e instanceof ToolAbortedError || ctrl.signal.aborted) return;
      void this.stats.record({ ...base, error: e });
      if (e instanceof ToolError && e.kind === 'decode_failed') {
        // The engine cannot read what the browser could: do not offer to read it again.
        this.stopCheck();
        this.files.set([]);
        this.refuse(file, 'damaged');
        return;
      } this.error.set(e instanceof ToolError ? e.message : 'Something went wrong.');
      this.view.error();
    } finally {
      if (this.ocrAbort === ctrl) this.ocrAbort = null;
      this.busy.set(false);
    }
  }

  protected async copyText() {
    try {
      await navigator.clipboard.writeText(this.ocrText() ?? '');
      this.copied.set(true);
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.error.set(this.i18n.t('Could not copy. Select the text and copy it by hand.'));
    }
  }

  protected remove(i: number) {
    // In a list the others that are still opening are not affected.
    if (!this.multiple()) {
      this.stopCheck();
      this.rejected.set(null); // it may say that the removed image is still open
    }
    this.files.set(this.files().filter((_, k) => k !== i));
    this.clearResults();
    // The pressed button may be gone now, and the focus with it.
    afterNextRender(() => {
      if (!this.doc.activeElement || this.doc.activeElement === this.doc.body) this.fileDrop().focus();
    }, { injector: this.injector });
  }

  protected move(i: number, d: -1 | 1) {
    const a = [...this.files()];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    this.files.set(a);
    this.clearResults();
  }

  protected setNum(which: 'width' | 'height', v: number | null) {
    (which === 'width' ? this.width : this.height).set(v === null || String(v) === '' ? null : Number(v));
  }

  private clearResults() {
    const href = this.ocrHref();
    if (href) URL.revokeObjectURL(href);
    this.ocrHref.set(null);
    this.ocrText.set(null);
    this.copied.set(false);
    for (const r of this.results()) URL.revokeObjectURL(r.url);
    this.results.set([]);
  }

  protected async run() {
    const files = this.files();
    if (files.length === 0 || this.busy() || this.check.running()) return;
    this.view.start();
    const id = ++this.runId;
    const mode = this.mode();
    const key = this.settingsKey();
    const outExt = mode === 'pdf' ? 'pdf' : EXT[this.outFormat(files[0])];
    this.busy.set(true);
    this.error.set(null);
    this.progress.set(null);
    this.clearResults();
    try {
      const out = { ...(mode === 'pdf' ? await this.makePdf(files) : await this.makeImage(files[0])), key };
      if (id !== this.runId || key !== this.settingsKey()) {
        URL.revokeObjectURL(out.url); // the settings changed while this was running
        return;
      }
      this.results.set([out]);
      this.view.show();
      void this.stats.record({
        tool: 'photo',
        converter: mode,
        inputExt: imageExtensionOf(files[0].name),
        outputExt: outExt,
        sizeBytes: files.reduce((n, f) => n + f.size, 0),
      });
    } catch (e) {
      if (id !== this.runId) return;
      this.error.set(e instanceof ToolError || e instanceof PhotoError ? e.message : 'Something went wrong.');
      this.view.error();
    } finally {
      if (id === this.runId) { this.busy.set(false); this.progress.set(null); }
    }
  }

  /** Metadata removal keeps the picture's own format when it can be encoded. */
  private outFormat(file: File): OutFormat {
    if (this.mode() === 'resize') return this.format();
    return file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpeg';
  }

  private async makeImage(file: File): Promise<Result> {
    const d = await decode(file);
    try {
      const resize = this.mode() === 'resize';
      const size = resize
        ? targetSize(d.width, d.height, { width: this.width(), height: this.height(), keepRatio: this.keepRatio() })
        : limitPixels(d.width, d.height);
      const format = this.outFormat(file);
      const blob = await reencode(d.bitmap, size.width, size.height, format, resize ? this.quality() / 100 : 0.92);
      return {
        url: URL.createObjectURL(blob),
        name: fileName(file.name, resize ? 'resized' : 'clean', format),
        size: blob.size,
        key: '',
        detail: `${size.width} × ${size.height} · ${format.toUpperCase()} · ${formatBytes(file.size)} → ${formatBytes(blob.size)}`,
      };
    } finally {
      d.bitmap.close();
    }
  }

  private async makePdf(files: File[]): Promise<Result> {
    const blob = await imagesToPdf(files, this.pageSize(), (n) => this.progress.set(this.i18n.t('{n} of {total}', { n, total: files.length })));
    return {
      url: URL.createObjectURL(blob),
      name: `${baseName(files[0].name)}${files.length > 1 ? `-and-${files.length - 1}-more` : ''}.pdf`,
      size: blob.size,
      key: '',
      detail: `${this.i18n.t(files.length === 1 ? '{n} page' : '{n} pages', { n: files.length })} · ${formatBytes(blob.size)}`,
    };
  }
}
