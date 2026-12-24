import { FullscreenToggle } from '../../shared/fullscreen';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../core/platform/clipboard';
import { markdownToHtml } from '../../core/markdown/render';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { firstFile } from '../../core/files/first-file';
import { mayReplaceText, readTextFile } from '../../core/files/text-file';
import { HtmlToMdError, htmlToMarkdown, MAX_HTML } from './html-to-md';
import { isMac } from '../../core/palette/palette';
import { Shortcuts } from '../../core/shortcuts/shortcuts.service';
import { showKeys } from '../../core/shortcuts/shortcut-keys';
import { Action, apply, htmlDocument, stats, titleOf } from './md-edit';

const MAX_FILE = 1_000_000;

type Mode = 'write' | 'html';

const SAMPLE = `# Welcome to the Markdown editor

Write on the left and see the result on the right. Nothing is uploaded.

## What you can do

- **Bold**, *italic*, ~~strikethrough~~ and \`code\`
- [Links](https://example.com)
- [x] Task lists
- [ ] Tables, quotes and code blocks

| Tool | Use |
| --- | --- |
| Toolbar | Click a button, or press Ctrl+B and Ctrl+I |
| Download | Save as .md or .html |

> Quotes work too.
`;

@Component({
  selector: 'app-markdown-page',
  imports: [FileDrop, FullscreenToggle, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './markdown-page.html',
  styleUrl: './markdown-page.scss',
})
export class MarkdownPage {
  protected readonly i18n = inject(I18n);
  private readonly keys = inject(Shortcuts);
  private readonly mac = isMac();
  /** The tooltip of a toolbar button; Bold and Italic show their current key. */
  protected tip(t: { id: Action; label: string; title: string }): string {
    const id = t.id === 'bold' ? 'md-bold' : t.id === 'italic' ? 'md-italic' : null;
    return id ? `${this.i18n.t(t.label)} (${showKeys(this.keys.keys(id)[0], this.mac)})` : this.i18n.t(t.title);
  }
  private readonly statsSvc = inject(StatsService);
  private readonly doc = inject(DOCUMENT);
  private readonly area = viewChild<ElementRef<HTMLTextAreaElement>>('area');

  protected readonly mode = signal<Mode>('write');
  protected readonly md = signal(SAMPLE);
  /** The example or the last file: replacing that needs no question. */
  private loaded = SAMPLE;
  protected readonly pick = new FilePick();
  protected readonly html = signal('');
  protected readonly bullet = signal<'-' | '*' | '+'>('-');
  protected readonly preview = signal('');
  protected readonly previewError = signal<string | null>(null);
  protected readonly copied = signal<string | null>(null);
  protected readonly counts = computed(() => stats(this.md()));
  protected readonly htmlOut = signal('');
  protected readonly htmlError = signal<string | null>(null);
  protected readonly maxHtml = MAX_HTML;

  protected readonly tools: readonly { id: Action; label: string; text: string; title: string; aria?: string }[] = [
    { id: 'bold', label: 'Bold', text: 'B', title: 'Bold', aria: 'Bold' },
    { id: 'italic', label: 'Italic', text: 'I', title: 'Italic', aria: 'Italic' },
    { id: 'strike', label: 'Strikethrough', text: 'S', title: 'Strikethrough', aria: 'Strikethrough' },
    { id: 'code', label: 'Inline code', text: '</>', title: 'Inline code', aria: 'Inline code' },
    { id: 'h1', label: 'Heading 1', text: 'H1', title: 'Heading 1', aria: 'H1 heading level 1' },
    { id: 'h2', label: 'Heading 2', text: 'H2', title: 'Heading 2', aria: 'H2 heading level 2' },
    { id: 'h3', label: 'Heading 3', text: 'H3', title: 'Heading 3', aria: 'H3 heading level 3' },
    { id: 'ul', label: 'Bulleted list', text: 'Bullets', title: 'Bulleted list' },
    { id: 'ol', label: 'Numbered list', text: 'Numbers', title: 'Numbered list' },
    { id: 'task', label: 'Task list', text: 'Tasks', title: 'Task list' },
    { id: 'quote', label: 'Quote', text: 'Quote', title: 'Quote' },
    { id: 'codeblock', label: 'Code block', text: 'Code block', title: 'Code block' },
    { id: 'link', label: 'Link', text: 'Link', title: 'Link' },
    { id: 'table', label: 'Table', text: 'Table', title: 'Table' },
    { id: 'hr', label: 'Horizontal rule', text: '―', title: 'Horizontal rule', aria: 'Horizontal rule' },
  ];

  private timer?: ReturnType<typeof setTimeout>;
  private run = 0;

  constructor() {
    void this.render();
    inject(DestroyRef).onDestroy(() => { clearTimeout(this.timer); clearTimeout(this.htmlTimer); });
  }

  protected setMode(m: Mode): void {
    if (m === this.mode()) return;
    this.pick.reset();
    this.mode.set(m);
  }

  protected setMd(v: string): void {
    this.pick.rejected.set(null);
    this.md.set(v);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.render(), 120);
  }

  private async render(): Promise<void> {
    const id = ++this.run;
    try {
      const out = await markdownToHtml(this.md());
      if (id !== this.run) return;
      this.preview.set(out);
      this.previewError.set(null);
    } catch (e) {
      if (id !== this.run) return;
      this.previewError.set(e instanceof ToolError ? e.message : 'The preview could not be drawn.');
    }
  }

  protected act(a: Action): void {
    const ta = this.area()?.nativeElement;
    if (!ta) return;
    const old = ta.value;
    const r = apply({ text: old, start: ta.selectionStart, end: ta.selectionEnd }, a);
    ta.focus();
    // Replace only the changed part through the browser's own editing command, so Ctrl+Z still undoes it.
    let p = 0;
    while (p < old.length && p < r.text.length && old[p] === r.text[p]) p++;
    let q = 0;
    while (q < old.length - p && q < r.text.length - p && old[old.length - 1 - q] === r.text[r.text.length - 1 - q]) q++;
    ta.setSelectionRange(p, old.length - q);
    const done = r.text.length - p - q > 0 ? document.execCommand('insertText', false, r.text.slice(p, r.text.length - q)) : document.execCommand('delete');
    if (!done || ta.value !== r.text) ta.value = r.text;
    this.setMd(ta.value);
    ta.setSelectionRange(r.start, r.end);
  }

  protected onKey(ev: KeyboardEvent): void {
    if (this.keys.matches(ev, 'md-bold')) { ev.preventDefault(); this.act('bold'); }
    else if (this.keys.matches(ev, 'md-italic')) { ev.preventDefault(); this.act('italic'); }
  }

  protected onMarkdown(files: File[]): void {
    const file = firstFile(files, (f) => /\.(md|markdown|txt)$/i.test(f.name))!;
    void this.pick.open(file, (f) => readTextFile(f, MAX_FILE), (text) => {
      if (!mayReplaceText(this.i18n, this.doc.defaultView, this.md(), this.loaded, file.name)) return false;
      this.loaded = text;
      this.setMd(text);
      return true;
    });
  }

  protected onHtml(files: File[]): void {
    void this.pick.open(firstFile(files, (f) => /\.html?$/i.test(f.name))!, (f) => readTextFile(f, MAX_FILE), (text) => this.setHtml(text));
  }

  // ---- HTML to Markdown ----

  private htmlTimer?: ReturnType<typeof setTimeout>;

  protected setHtml(v: string): void {
    this.pick.rejected.set(null);
    this.html.set(v);
    clearTimeout(this.htmlTimer);
    this.htmlTimer = setTimeout(() => this.convert(), v.length > 50_000 ? 300 : 80);
  }

  protected setBullet(b: '-' | '*' | '+'): void {
    this.bullet.set(b);
    this.convert();
  }

  private convert(): void {
    try {
      this.htmlOut.set(htmlToMarkdown(this.html(), { bullet: this.bullet() }));
      this.htmlError.set(null);
    } catch (e) {
      this.htmlOut.set('');
      this.htmlError.set(e instanceof HtmlToMdError ? e.message : 'This HTML could not be converted.');
    }
  }

  /** Pasting from a web page or a Word document brings rich HTML along: use it instead of the plain text. */
  protected onPasteHtml(ev: ClipboardEvent): void {
    const h = ev.clipboardData?.getData('text/html');
    const ta = ev.target as HTMLTextAreaElement;
    // Only when the box is empty or everything is selected: otherwise a normal paste keeps what was typed.
    const replacesAll = ta.value === '' || (ta.selectionStart === 0 && ta.selectionEnd === ta.value.length);
    if (!h || !replacesAll) return;
    ev.preventDefault();
    ta.value = h;
    this.pick.rejected.set(null);
    this.html.set(h);
    this.convert();
  }

  protected useMarkdownResult(): void {
    this.setMd(this.htmlOut());
    this.setMode('write');
  }

  // ---- output ----

  /** The HTML for export is drawn again from the current text, never from a preview that is still catching up. */
  private async freshHtml(): Promise<string | null> {
    try { return await markdownToHtml(this.md()); } catch (e) { this.previewError.set(e instanceof ToolError ? e.message : 'The HTML could not be made.'); return null; }
  }

  protected async copy(kind: 'md' | 'html' | 'out'): Promise<void> {
    const text = kind === 'md' ? this.md() : kind === 'out' ? this.htmlOut() : await this.freshHtml();
    if (!text) return;
    await copyText(text);
    this.copied.set(kind);
    setTimeout(() => this.copied.set(null), 1500);
    this.record(kind === 'out' ? 'html-to-markdown' : 'markdown-edit');
  }

  protected async download(kind: 'md' | 'html' | 'out'): Promise<void> {
    const fresh = kind === 'html' ? await this.freshHtml() : '';
    if (fresh === null) return;
    const [text, name, type] =
      kind === 'html' ? [htmlDocument(fresh, titleOf(this.md())), 'document.html', 'text/html']
      : kind === 'md' ? [this.md(), 'document.md', 'text/markdown']
      : [this.htmlOut(), 'converted.md', 'text/markdown'];
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.record(kind === 'out' ? 'html-to-markdown' : 'markdown-edit');
  }

  /** Only which converter and how big, never the text. */
  private record(converter: 'markdown-edit' | 'html-to-markdown'): void {
    void this.statsSvc.record({ tool: 'markdown', converter, inputExt: converter === 'markdown-edit' ? 'md' : 'html', sizeBytes: (converter === 'markdown-edit' ? this.md() : this.html()).length });
  }
}
