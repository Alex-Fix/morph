import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, model, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import type { Note } from './docx-blocks';
import { fontsUrl } from '../../shared/pdf/pdf-fonts';
import { saveFonts } from '../../shared/pdf/save-fonts';
import type { WordFamily, WordPdfResult } from './docx-pdf';
import { WORD_ACCEPT, refusal } from './word-file';
import { WORD_PDF_RUNNER } from './word-pdf-runner';
import { ResultArea, resultView } from '../../shared/result-view';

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
  boxes: 'Some text in boxes or inserted documents was left out.',
  rtl: 'Text that runs from right to left, such as Hebrew, is not in the right order.',
};

/** The Word to PDF tab: choose a file, a few options, and the PDF. */
@Component({
  selector: 'app-word-pdf-panel',
  imports: [FormsModule, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-pdf-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './word-drop.scss', './word-pdf-panel.scss'],
})
export class WordPdfPanel {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  /** The Word file. Both Word tabs use the same one, whichever it was chosen in. */
  readonly file = model<File | null>(null);

  protected readonly i18n = inject(I18n);
  private readonly runner = inject(WORD_PDF_RUNNER);
  private readonly stats = inject(StatsService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly base = this.document.baseURI;
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly makeButton = viewChild<ElementRef<HTMLButtonElement>>('makeButton');
  private abort?: AbortController;

  protected readonly bytes = formatBytes;
  protected readonly accept = WORD_ACCEPT;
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
    // Another file, also from the other tab: what was made or is being made is not about it.
    effect(() => {
      this.file();
      untracked(() => {
        this.abort?.abort();
        this.error.set(null);
        this.clearOutput();
      });
    });
    this.destroyRef.onDestroy(() => {
      this.abort?.abort();
      this.clearOutput();
    });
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
    const no = refusal(this.i18n, file, this.file());
    this.error.set(no);
    if (!no) this.file.set(file);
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
    this.view.start();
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
        { blob: file, page: this.page(), family: this.family(), pageNumbers: this.pageNumbers(), fontsUrl: fontsUrl(this.base) },
        { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) },
      );
      if (ctrl.signal.aborted) return;
      this.output.set({ url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), name: `${file.name.replace(/\.docx$/i, '') || 'document'}.pdf`, size: bytes.length, result });
      this.view.show();
      void saveFonts(fontsUrl(this.base), this.document.defaultView);
      void this.stats.record(report);
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) {
        this.error.set(this.i18n.t(e instanceof ToolError && e.kind !== 'unexpected' ? e.message : 'This document could not be turned into a PDF.'));
        void this.stats.record({ ...report, error: e });
      }
      if (this.file() === file) this.focusNext(this.makeButton);
      if (this.error()) this.view.error();
    } finally {
      this.busy.set(false);
    }
  }

  /** The button that was pressed is gone after the press, so the focus moves on to what replaced it. */
  private focusNext(target: () => ElementRef<HTMLElement> | undefined) {
    if (this.destroyRef.destroyed) return; // the page was left while the job ran
    afterNextRender(() => {
      const active = this.document.activeElement;
      const next = target()?.nativeElement;
      // A person who went on to something else while the job ran keeps the focus there.
      if (next && (!active || active.contains(next))) next.focus();
    }, { injector: this.injector });
  }

  private clearOutput() {
    const o = this.output();
    this.output.set(null);
    if (o) URL.revokeObjectURL(o.url);
  }
}
