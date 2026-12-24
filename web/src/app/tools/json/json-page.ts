import { FullscreenToggle } from '../../shared/fullscreen';
import { copyText } from '../../core/platform/clipboard';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SendTo } from '../../shared/send-to';
import { I18n } from '../../core/i18n/i18n.service';
import { Handoff } from '../../core/handoff/handoff';
import { ResultOffer } from '../../core/extension/result-offer';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { firstFile } from '../../core/files/first-file';
import { readTextFile } from '../../core/files/text-file';
import { JsonToolService } from './json-tool.service';
import { JsonIndent, JsonMode } from './json-format';
import { Flat, containerPaths, flattenTree, keyText } from './json-tree';

/** Above this size the tree is not built: parsing and drawing it would freeze the page. */
const MAX_TREE_CHARS = 2_000_000;
const PAGE_ROWS = 1000;

const SAMPLE = '{"project":"morph","version":"0.1.0","tools":["json","csv"],"offline":true,"limits":{"maxFileMb":200,"workers":1}}';

@Component({
  selector: 'app-json-page',
  imports: [FileDrop, FullscreenToggle, FormsModule, SendTo],
  providers: [JsonToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-page.html',
  styleUrl: './json-page.scss',
})
export class JsonPage {
  private readonly tool = inject(JsonToolService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly input = signal(SAMPLE);
  protected readonly pick = new FilePick();
  protected readonly mode = signal<JsonMode>('pretty');
  protected readonly indent = signal<JsonIndent>(2);
  protected readonly output = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly sizes = signal<{ inB: number; outB: number; ms: number } | null>(null);
  protected readonly copied = signal(false);

  /** Whether the output is shown as text or as a tree whose nodes can be collapsed. */
  protected readonly view = signal<'text' | 'tree'>('text');
  /** Nodes the person has closed, by path. Kept while the text is edited. */
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  protected readonly rowLimit = signal(PAGE_ROWS);
  private readonly parsedTree = computed<{ ok: true; value: unknown } | { ok: false; tooBig: boolean }>(() => {
    if (this.view() !== 'tree' || !this.valid()) return { ok: false, tooBig: false };
    const t = this.output();
    if (t.length > MAX_TREE_CHARS) return { ok: false, tooBig: true };
    try { return { ok: true, value: JSON.parse(t) }; } catch { return { ok: false, tooBig: false }; }
  });
  protected readonly tooBigForTree = computed(() => { const p = this.parsedTree(); return !p.ok && p.tooBig; });
  protected readonly flat = computed<Flat>(() => {
    const p = this.parsedTree();
    return p.ok ? flattenTree(p.value, this.collapsed(), this.rowLimit()) : { rows: [], truncated: false };
  });
  protected readonly hasTree = computed(() => this.parsedTree().ok);

  protected readonly keyText = keyText;
  /** What a screen reader calls a node: its property name, its index or "root". */
  protected nameOf(r: { key: string | null; index: number | null }): string {
    return r.key !== null ? keyText(r.key) : r.index !== null ? '[' + r.index + ']' : this.i18n.t('root');
  }

  protected toggle(path: string): void {
    this.collapsed.update((s) => { const n = new Set(s); if (!n.delete(path)) n.add(path); return n; });
  }
  protected expandAll(): void { this.collapsed.set(new Set()); this.rowLimit.set(PAGE_ROWS); }
  protected collapseAll(): void {
    const p = this.parsedTree();
    if (p.ok) { this.collapsed.set(containerPaths(p.value)); this.rowLimit.set(PAGE_ROWS); }
  }
  protected showMore(): void { this.rowLimit.update((n) => n + PAGE_ROWS); }
  protected setView(v: 'text' | 'tree'): void { this.view.set(v); this.rowLimit.set(PAGE_ROWS); }
  protected readonly valid = computed(() => this.error() === null);
  protected readonly errorText = computed(() => {
    const e = this.error() ?? '';
    const m = /^This is not valid JSON\. Check line (\d+), column (\d+)\.$/.exec(e);
    return m ? this.i18n.t('This is not valid JSON. Check line {line}, column {column}.', { line: m[1], column: m[2] }) : this.i18n.t(e);
  });

  constructor() {
    const h = this.handoff.take('json');
    if (h) this.input.set(h.text);
    // Text that came from a field in the page can be put back there (the banner's button reads this).
    inject(ResultOffer).offer('json', () => (this.valid() ? this.output() : ''));
    // A new result starts from the first rows again.
    effect(() => { this.output(); this.rowLimit.set(PAGE_ROWS); });
    effect(() => {
      const job = { text: this.input(), mode: this.mode(), indent: this.indent() };
      void this.process(job);
    });
  }

  private seq = 0;
  private async process(job: { text: string; mode: JsonMode; indent: JsonIndent }) {
    const mine = ++this.seq;
    const started = performance.now();
    try {
      const r = await this.tool.run(job);
      if (mine !== this.seq) return;
      this.output.set(r.text);
      this.error.set(null);
      this.sizes.set({ inB: r.inputBytes, outB: r.outputBytes, ms: Math.round(performance.now() - started) });
    } catch (e) {
      if (mine !== this.seq) return;
      this.error.set(e instanceof Error ? e.message : 'This is not valid JSON.');
    }
  }

  protected setIndent(v: string) {
    this.indent.set(v === 'tab' ? 'tab' : (Number(v) as 2 | 4));
  }

  protected setInput(v: string) {
    this.pick.rejected.set(null);
    this.input.set(v);
  }

  protected onFiles(files: File[]) {
    void this.pick.open(firstFile(files, (f) => /\.json$/i.test(f.name))!, (f) => readTextFile(f), (text) => this.setInput(text));
  }

  protected async copy() {
    await copyText(this.output());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  protected save() {
    const url = URL.createObjectURL(new Blob([this.output()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = this.mode() === 'minify' ? 'data.min.json' : 'data.json';
    a.click();
    URL.revokeObjectURL(url);
  }
}
