import { firstFile } from '../../core/files/first-file';
import { mayReplaceText, readTextFile } from '../../core/files/text-file';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { formatBytes } from '../photo/photo';
import { PdfFamily, fontsUrl } from '../../shared/pdf/pdf-fonts';
import { saveFonts } from '../../shared/pdf/save-fonts';
import type { PageSize, PdfResult, Source } from './render-pdf';
import { TOPDF_RUNNER } from './topdf-runner';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { ResultArea, resultView } from '../../shared/result-view';

const SAMPLE = '# Meeting notes\n\nWrite **Markdown** here, or paste plain text.\n\n- headings, lists and quotes\n- `code` and tables\n\n> A quote looks like this.\n';
const MAX_FILE = 2 * 1024 * 1024;

@Component({
  selector: 'app-topdf-page',
  imports: [FileDrop, FormsModule, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './topdf-page.html',
  styleUrl: './topdf-page.scss',
})
export class ToPdfPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(TOPDF_RUNNER);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly fonts = fontsUrl(this.document.baseURI);
  private readonly makeButton = viewChild<ElementRef<HTMLButtonElement>>('makeButton');
  private url: string | null = null;
  private job?: AbortController;

  protected readonly bytes = formatBytes;
  protected readonly source = signal<Source>('markdown');
  protected readonly text = signal(SAMPLE);
  /** The example or the last file: replacing that needs no question. */
  private loaded = SAMPLE;
  protected readonly pick = new FilePick();
  protected readonly family = signal<PdfFamily>('sans');
  protected readonly size = signal(11);
  protected readonly page = signal<PageSize>('a4');
  protected readonly pageNumbers = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<(Omit<PdfResult, 'bytes'> & { url: string; size: number }) | null>(null);

  constructor() {
    const held = inject(Handoff).take('topdf');
    if (held) {
      this.loaded = held.text;
      this.text.set(held.text);
      this.source.set(held.mode === 'markdown' ? 'markdown' : 'text');
    }
    inject(DestroyRef).onDestroy(() => {
      this.job?.abort();
      this.revoke();
    });
  }

  private revoke() {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.result.set(null);
  }

  /** Any change makes the finished PDF out of date. */
  protected changed() {
    this.job?.abort();
    this.busy.set(false);
    this.revoke();
    this.error.set(null);
  }

  protected set<T>(s: { set(v: T): void }, v: T) {
    s.set(v);
    this.changed();
  }

  protected setText(v: string) {
    this.pick.rejected.set(null);
    this.set(this.text, v);
  }

  protected onFiles(files: File[]) {
    const file = firstFile(files, (f) => /\.(md|markdown|txt)$/i.test(f.name))!;
    void this.pick.open(file, (f) => readTextFile(f, MAX_FILE), (text) => {
      if (!mayReplaceText(this.i18n, this.document.defaultView, this.text(), this.loaded, file.name)) return false;
      this.loaded = text;
      this.source.set(/\.(md|markdown)$/i.test(file.name) ? 'markdown' : 'text');
      this.setText(text);
      this.view.cancel(); // the text is only open; Make PDF makes the result
      return true;
    });
  }

  protected cancel() {
    this.changed();
    this.view.cancel();
    // The Cancel button is gone after the press, so the focus goes back to the button that started the job.
    afterNextRender(() => this.makeButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async make() {
    if (this.busy()) return;
    this.view.start();
    const job = (this.job = new AbortController());
    this.revoke();
    this.error.set(null);
    this.busy.set(true);
    const text = this.text();
    const markdown = this.source() === 'markdown';
    // Only the kind of text and its length are reported.
    const report = { tool: 'topdf', converter: `${markdown ? 'markdown' : 'text'}-to-pdf`, inputExt: markdown ? 'md' : 'txt', outputExt: 'pdf', sizeBytes: text.length };
    try {
      const { bytes, ...r } = await this.runner.run(
        { text, source: this.source(), family: this.family(), size: this.size(), page: this.page(), pageNumbers: this.pageNumbers(), fontsUrl: this.fonts },
        { signal: job.signal },
      );
      if (job.signal.aborted) return;
      this.url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      this.result.set({ ...r, url: this.url, size: bytes.length });
      this.view.show();
      void saveFonts(this.fonts, this.document.defaultView);
      void this.stats.record(report);
    } catch (e) {
      if (job.signal.aborted || e instanceof ToolAbortedError) return;
      const expected = e instanceof ToolError && e.kind !== 'unexpected' && e.kind !== 'worker_crash' && e.kind !== 'load_failed';
      this.error.set(expected ? e.message : 'Could not make this PDF.'); // the messages of the libraries can quote the text
      this.view.error();
      if (!expected) void this.stats.record({ ...report, error: e });
    } finally {
      if (!job.signal.aborted) this.busy.set(false);
    }
  }
}
