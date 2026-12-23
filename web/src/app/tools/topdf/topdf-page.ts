import { NOT_TEXT, looksBinary } from '../../core/files/text-guard';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { formatBytes } from '../photo/photo';
import { Family, PageSize, Source, makePdf } from './render-pdf';
import { ResultArea, resultView } from '../../shared/result-view';

const SAMPLE = '# Meeting notes\n\nWrite **Markdown** here, or paste plain text.\n\n- headings, lists and quotes\n- `code` and tables\n\n> A quote looks like this.\n';
const MAX_FILE = 2 * 1024 * 1024;

@Component({
  selector: 'app-topdf-page',
  imports: [FormsModule, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './topdf-page.html',
  styleUrl: '../../shared/tool-page.scss',
})
export class ToPdfPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private url: string | null = null;
  private run = 0;

  protected readonly bytes = formatBytes;
  protected readonly source = signal<Source>('markdown');
  protected readonly text = signal(SAMPLE);
  protected readonly family = signal<Family>('sans');
  protected readonly size = signal(11);
  protected readonly page = signal<PageSize>('a4');
  protected readonly pageNumbers = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<{ url: string; pages: number; size: number; replaced: number; examples: string[] } | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.run++;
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
    this.run++;
    this.busy.set(false);
    this.revoke();
    this.error.set(null);
  }

  protected set<T>(s: { set(v: T): void }, v: T) {
    s.set(v);
    this.changed();
  }

  protected async openFile(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    this.view.start();
    this.changed();
    if (f.size > MAX_FILE) {
      this.error.set('That file is too large (limit 2 MB).');
      this.view.error();
      return;
    }
    try {
      const text = await f.text();
      if (looksBinary(text)) {
        this.error.set(NOT_TEXT);
        this.view.error();
        return;
      }
      this.text.set(text);
    } catch {
      this.error.set('That file could not be read.');
      this.view.error();
      return;
    }
    this.source.set(/\.(md|markdown)$/i.test(f.name) ? 'markdown' : 'text');
    this.view.cancel(); // the text is only open; Make PDF makes the result
    this.changed();
  }

  protected async make() {
    if (this.busy()) return;
    this.view.start();
    const id = ++this.run;
    this.revoke();
    this.error.set(null);
    this.busy.set(true);
    const input = this.text();
    try {
      const r = await makePdf(input, { source: this.source(), family: this.family(), size: this.size(), page: this.page(), pageNumbers: this.pageNumbers() });
      if (id !== this.run) return;
      this.url = URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' }));
      this.result.set({ url: this.url, pages: r.pages, size: r.bytes.length, replaced: r.replaced, examples: r.examples });
      this.view.show();
      void this.stats.record({ tool: 'topdf', converter: `${this.source() === 'markdown' ? 'markdown' : 'text'}-to-pdf`, inputExt: this.source() === 'markdown' ? 'md' : 'txt', outputExt: 'pdf', sizeBytes: input.length });
    } catch (e) {
      if (id !== this.run) return;
      this.error.set(e instanceof ToolError ? e.message : 'Could not make this PDF.');
      this.view.error();
      if (!(e instanceof ToolError)) void this.stats.record({ tool: 'topdf', converter: 'text-to-pdf', inputExt: 'txt', outputExt: 'pdf', sizeBytes: input.length, error: e });
    } finally {
      if (id === this.run) this.busy.set(false);
    }
  }
}
