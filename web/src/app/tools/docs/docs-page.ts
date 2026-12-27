import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { csvToJson, DocsError, jsonToCsv } from './csv-json';
import { DocxResult, docxToHtml, markdownToHtml } from './convert';
import { I18n } from '../../core/i18n/i18n.service';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { rejectedFileText } from '../../core/files/rejected-file';
import { followTab } from '../../core/search/follow-tab';
import { Tab, knownTab, tabList } from '../../core/search/tabs';
import { formatBytes } from '../../core/offline/offline';
import { WORD_ACCEPT, isWordFile, wordFileProblem } from './word-file';
import { WordPdfPanel } from './word-pdf-panel';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'docs'>;
type Direction = 'csv-to-json' | 'json-to-csv';

const SAMPLE_MD = '# Hello\n\nWrite **Markdown** here.\n\n- one\n- two\n';

@Component({
  selector: 'app-docs-page',
  imports: [FormsModule, FileDrop, WordPdfPanel, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './docs-page.html',
  styleUrl: './docs-page.scss',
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
  protected readonly copied = signal(false);

  /** The Word to PDF tab is made when it is first opened and then kept, so a look at another tab does not throw the PDF away. */
  protected readonly pdfOpened = signal(false);
  protected readonly bytes = formatBytes;
  protected readonly accept = WORD_ACCEPT;
  /** The Word file, shared by both Word tabs. */
  protected readonly wordFile = signal<File | null>(null);

  protected readonly isWord = computed(() => this.mode() === 'docx' || this.mode() === 'wordpdf');
  protected readonly check = new FileCheck();
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  /** True while the Word to PDF tab makes a PDF; the file is locked there. */
  protected readonly pdfBusy = signal(false);

  /** The file that Word to HTML has read, or tried to. */
  private readFile: File | null = null;
  /** Why `readFile` could not be read. It is shown again whenever Word to HTML is opened. */
  private readError: string | null = null;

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
    const held = inject(FileHandoff).takeWithMode('docs');
    if (held) {
      const tab = knownTab('docs', held.mode);
      if (tab) this.setMode(tab);
      void this.openWord(held.files[0], false);
    }
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.mdTimer);
      this.revoke();
    });
    this.renderMarkdown();
    followTab('docs', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    if (this.isWord()) this.rejected.set(null); // it was on screen; a file refused while another tab was shown is still to be explained
    this.mode.set(m);
    if (m === 'wordpdf') this.pdfOpened.set(true);
    this.error.set(m === 'docx' && this.wordFile() === this.readFile ? this.readError : null);
    this.copied.set(false);
    this.clearDownload();
    void this.readOpenFile();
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

  protected onFiles(files: File[]) {
    // With several files the page stays at the line that says the others were left out; the result is only announced.
    void this.openWord(firstFile(files, isWordFile)!, files.length === 1);
  }

  /**
   * Tries out a file by reading all of it, for both Word tabs. The open one stays until this one is fine.
   * `reveal` is false for a file that came with the page: nothing was pressed here, so the focus stays.
   */
  private async openWord(file: File, reveal = true) {
    this.view.start();
    this.rejected.set(null);
    const from = this.mode();
    try {
      const doc = await this.check.check(async () => {
        const problem = await wordFileProblem(file);
        if (problem) throw new ToolError(problem);
        return docxToHtml(file);
      });
      if (doc === OVERTAKEN) return;
      this.view.cancel();
      this.wordFile.set(file);
      if (this.mode() === 'docx') this.showDocx(file, doc, reveal && from === 'docx');
      else this.dropDocx(); // Word to HTML reads it when that tab is opened
    } catch (e) {
      const reason = this.i18n.t(e instanceof ToolError ? e.message : 'Something went wrong.');
      this.rejected.set(rejectedFileText(this.i18n, file.name, reason, this.wordFile()?.name));
      this.view.error();
    }
    void this.readOpenFile();
  }

  /** Word to HTML reads the open file when it was chosen in the other Word tab. */
  private async readOpenFile() {
    const file = this.wordFile();
    if (this.mode() !== 'docx' || !file || file === this.readFile || this.check.running()) return;
    this.view.start();
    this.dropDocx();
    try {
      const doc = await this.check.check(() => docxToHtml(file));
      if (doc !== OVERTAKEN) this.showDocx(file, doc, false); // else a newer file is being tried out; when it is refused, this one is read again
    } catch (e) {
      if (this.mode() !== 'docx') return; // read again, and explained, when this tab is opened
      this.readFile = file;
      this.readError = e instanceof ToolError ? e.message : 'Something went wrong.';
      this.error.set(this.readError);
      this.view.error();
    }
  }

  /** What is on screen is not about the open file any more. */
  private dropDocx() {
    this.docx.set(null);
    this.clearDownload();
  }

  private showDocx(file: File, doc: DocxResult, reveal: boolean) {
    this.readFile = file;
    this.readError = null;
    this.error.set(null);
    this.clearDownload();
    this.docx.set({ ...doc, name: file.name });
    if (reveal) this.view.show();
    else this.view.announce();
    void this.stats.record({ tool: 'docs', converter: 'docx-to-html', inputExt: 'docx', outputExt: 'html', sizeBytes: file.size });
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
