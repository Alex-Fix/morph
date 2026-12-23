import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { csvToJson, DocsError, jsonToCsv } from './csv-json';
import { docxToHtml, markdownToHtml } from './convert';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { followTab } from '../../core/search/follow-tab';
import { Tab, tabList } from '../../core/search/tabs';
import { formatBytes } from '../../core/offline/offline';
import { WORD_ACCEPT, refusal } from './word-file';
import { WordPdfPanel } from './word-pdf-panel';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'docs'>;
type Direction = 'csv-to-json' | 'json-to-csv';

const SAMPLE_MD = '# Hello\n\nWrite **Markdown** here.\n\n- one\n- two\n';

@Component({
  selector: 'app-docs-page',
  imports: [FormsModule, WordPdfPanel, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './docs-page.html',
  styleUrls: ['./docs-page.scss', './word-drop.scss'],
})
export class DocsPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private urls: string[] = [];

  protected readonly modes = tabList('docs');
  protected readonly mode = signal<Mode>('docx');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  protected readonly dragging = signal(false);

  /** The Word to PDF tab is made when it is first opened and then kept, so a look at another tab does not throw the PDF away. */
  protected readonly pdfOpened = signal(false);
  protected readonly bytes = formatBytes;
  protected readonly accept = WORD_ACCEPT;
  /** The Word file, shared by both Word tabs. */
  protected readonly wordFile = signal<File | null>(null);

  /** The file that Word to HTML has read, or is reading. */
  private readFile: File | null = null;

  // docx
  protected readonly docx = signal<{ html: string; text: string; warnings: number; name: string } | null>(null);
  protected readonly docxView = signal<'preview' | 'html' | 'text'>('preview');
  protected readonly download = signal<{ url: string; name: string } | null>(null);

  // markdown
  protected readonly md = signal(SAMPLE_MD);
  protected readonly mdHtml = signal('');
  private mdTimer?: ReturnType<typeof setTimeout>;
  private mdRun = 0;

  // csv/json
  protected readonly direction = signal<Direction>('csv-to-json');
  protected readonly detectTypes = signal(true);
  protected readonly cjInput = signal('name,age,active\nAda,36,true\nLin,29,false');
  protected readonly cj = computed(() => {
    try {
      const text = this.direction() === 'csv-to-json' ? csvToJson(this.cjInput(), this.detectTypes()) : jsonToCsv(this.cjInput());
      return { text, error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof DocsError ? e.message : 'Something went wrong.' };
    }
  });

  constructor() {
    const held = inject(FileHandoff).take('docs');
    if (held) this.openWord(held[0], false);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.mdTimer);
      this.revoke();
    });
    this.renderMarkdown();
    followTab('docs', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    if (m === 'wordpdf') this.pdfOpened.set(true);
    this.error.set(null);
    this.copied.set(false);
    this.clearDownload();
    const file = this.wordFile();
    if (m === 'docx' && file && file !== this.readFile) void this.loadDocx(file, false); // chosen in the other Word tab
  }

  protected setDocxView(v: 'preview' | 'html' | 'text') {
    this.docxView.set(v);
    this.copied.set(false);
    this.clearDownload();
  }

  private clearDownload() {
    this.download.set(null);
    this.revoke();
  }

  protected setDirection(d: Direction) {
    if (d === this.direction()) return;
    const r = this.cj();
    this.direction.set(d);
    if (r.text && !r.error) this.cjInput.set(r.text);
  }

  private revoke() {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.openWord(file);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file) this.openWord(file);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  /** `reveal` is false for a file that came with the page: nothing was pressed here, so the focus stays. */
  private openWord(file: File, reveal = true) {
    this.view.start();
    const no = refusal(this.i18n, file, this.wordFile());
    if (no) { this.error.set(no); this.view.error(); return; }
    this.wordFile.set(file);
    void this.loadDocx(file, reveal);
  }

  private async loadDocx(file: File, reveal: boolean) {
    this.view.start();
    this.readFile = file;
    this.busy.set(true);
    this.error.set(null);
    this.docx.set(null);
    this.clearDownload();
    try {
      const r = await docxToHtml(file);
      if (this.readFile !== file) return;
      this.docx.set({ ...r, name: file.name });
      if (reveal) this.view.show();
      else this.view.announce();
      void this.stats.record({ tool: 'docs', converter: 'docx-to-html', inputExt: 'docx', outputExt: 'html', sizeBytes: file.size });
    } catch (e) {
      if (this.readFile !== file) return;
      if (this.mode() !== 'docx') this.readFile = null; // read again, and explained, when this tab is opened
      else {
        this.error.set(e instanceof ToolError ? e.message : 'Something went wrong.');
        this.view.error();
      }
    } finally {
      if (this.readFile === file || this.readFile === null) this.busy.set(false);
    }
  }

  protected setMd(v: string) {
    this.md.set(v);
    this.clearDownload();
    clearTimeout(this.mdTimer);
    this.mdTimer = setTimeout(() => this.renderMarkdown(), 250);
  }

  private async renderMarkdown() {
    const run = ++this.mdRun;
    try {
      const html = await markdownToHtml(this.md());
      if (run !== this.mdRun) return;
      this.mdHtml.set(html);
      if (this.mode() === 'markdown') this.error.set(null);
    } catch (e) {
      if (run !== this.mdRun) return;
      this.mdHtml.set('');
      if (this.mode() === 'markdown') this.error.set(e instanceof ToolError ? e.message : 'Something went wrong.');
    }
  }

  protected downloadFile(content: string, name: string, type: string) {
    this.revoke();
    const url = URL.createObjectURL(new Blob([content], { type }));
    this.urls.push(url);
    this.download.set({ url, name });
  }

  protected async copy(value: string, converter: string) {
    await copyText(value);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'docs', converter, inputExt: 'txt', sizeBytes: value.length });
  }

  protected htmlDoc(body: string): string {
    return `<!doctype html>\n<html><head><meta charset="utf-8"><title>Document</title></head>\n<body>\n${body}\n</body></html>\n`;
  }

  protected outName(name: string): string {
    const dot = name.lastIndexOf('.');
    return `${(dot > 0 ? name.slice(0, dot) : name) || 'document'}.html`;
  }
}
