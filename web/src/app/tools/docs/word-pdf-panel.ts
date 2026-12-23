import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import type { Note } from './docx-blocks';
import type { WordPdfResult } from './docx-pdf';
import { FONTS_VERSION, WordFamily } from './pdf-fonts';
import { WORD_PDF_RUNNER } from './word-pdf-runner';

interface Output { url: string; name: string; size: number; result: Omit<WordPdfResult, 'bytes'> }

/** What the person is told about each difference. The keys of the texts in the language files. */
export const NOTE_TEXTS: Readonly<Record<Note, string>> = {
  headers: 'Headers and footers were left out.',
  charts: 'Charts and diagrams were left out.',
  equations: 'Equations were left out.',
  hidden: 'Hidden text was left out.',
  comments: 'Comments were left out.',
  changes: 'Tracked changes are shown as if they had been accepted.',
  numbers: 'Some list numbers may look different from Word.',
  rtl: 'Text that runs from right to left, such as Hebrew, is not in the right order.',
};

/** The Word to PDF tab: choose a file, a few options, and the PDF. */
@Component({
  selector: 'app-word-pdf-panel',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-pdf-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './word-pdf-panel.scss'],
})
export class WordPdfPanel implements OnInit {
  /** A Word file that was already chosen in another tab. Only looked at when this tab is first opened. */
  readonly start = input<File | null>(null);

  protected readonly i18n = inject(I18n);
  private readonly runner = inject(WORD_PDF_RUNNER);
  private readonly stats = inject(StatsService);
  private readonly injector = inject(Injector);
  private readonly base = inject(DOCUMENT).baseURI;
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly makeButton = viewChild<ElementRef<HTMLButtonElement>>('makeButton');
  private readonly outcome = viewChild<ElementRef<HTMLElement>>('outcome');
  private abort?: AbortController;

  protected readonly bytes = formatBytes;
  protected readonly file = signal<File | null>(null);
  protected readonly page = signal<'a4' | 'letter'>('a4');
  protected readonly family = signal<WordFamily>('sans');
  protected readonly pageNumbers = signal(true);
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  private readonly progress = signal(0);
  protected readonly pct = computed(() => Math.round(this.progress() * 100));
  protected readonly error = signal<string | null>(null);
  protected readonly output = signal<Output | null>(null);

  /** One line for each thing that is missing or different. */
  protected readonly differences = computed(() => {
    const r = this.output()?.result;
    if (!r) return [];
    const out: string[] = [];
    const n = r.missingPictures;
    if (n > 0) out.push(n === 1 ? this.i18n.t('{n} picture could not be included.', { n }) : this.i18n.t('{n} pictures could not be included.', { n }));
    for (const note of r.notes) out.push(this.i18n.t(NOTE_TEXTS[note]));
    const values = { n: r.replaced, examples: r.examples.join(' ') };
    if (r.replaced > 0) out.push(r.replaced === 1 ? this.i18n.t('{n} character ({examples}) is not in the font and is shown as "?".', values) : this.i18n.t('{n} characters ({examples}) are not in the font and are shown as "?".', values));
    return out;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.clearOutput();
    });
  }

  ngOnInit() {
    const f = this.start();
    if (f) this.load(f);
  }

  protected onPick(ev: Event) {
    const field = ev.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = '';
    if (file) this.load(file);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file) this.load(file);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    if (!this.busy()) this.dragging.set(true);
  }

  private load(file: File) {
    if (this.busy()) return;
    this.clearOutput();
    if (!/\.docx$/i.test(file.name)) {
      this.error.set('Choose a .docx file. Older .doc files are not supported; save it as .docx first.');
      return;
    }
    this.error.set(null);
    this.file.set(file);
  }

  /** Any change makes the finished PDF out of date. */
  protected set<T>(s: { set(v: T): void }, v: T) {
    s.set(v);
    this.error.set(null);
    this.clearOutput();
  }

  protected cancel() {
    this.abort?.abort();
  }

  protected async make() {
    const file = this.file();
    if (!file || this.busy()) return;
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.clearOutput();
    this.focusNext(this.cancelButton);
    // Only the kind of file and its size are reported; the name and the content stay here.
    const report = { tool: 'docs', converter: 'docx-to-pdf', inputExt: 'docx', outputExt: 'pdf', sizeBytes: file.size };
    try {
      const { bytes, ...result } = await this.runner.run(
        { blob: file, page: this.page(), family: this.family(), pageNumbers: this.pageNumbers(), fontsUrl: new URL(`fonts/${FONTS_VERSION}/`, this.base).href },
        { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) },
      );
      if (ctrl.signal.aborted) return;
      this.output.set({ url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), name: `${file.name.replace(/\.docx$/i, '') || 'document'}.pdf`, size: bytes.length, result });
      this.focusNext(this.outcome);
      void this.stats.record(report);
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) {
        this.error.set(e instanceof ToolError && e.kind !== 'unexpected' ? e.message : 'This document could not be turned into a PDF.');
        void this.stats.record({ ...report, error: e });
      }
      this.focusNext(this.makeButton);
    } finally {
      this.busy.set(false);
    }
  }

  /** The button that was pressed is gone after the press, so the focus moves on to what replaced it. */
  private focusNext(target: () => ElementRef<HTMLElement> | undefined) {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }

  private clearOutput() {
    const o = this.output();
    this.output.set(null);
    if (o) URL.revokeObjectURL(o.url);
  }
}
