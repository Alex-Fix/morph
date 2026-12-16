import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { DiffError, JsonDiff, diffJson, parseSide } from './json-diff';
import { DIALECTS, FormatOptions, Language, formatCode } from './format';

type Mode = 'diff' | Language;

const SAMPLES: Record<Language, string> = {
  sql: "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id=u.id where u.active = true and o.created_at > '2024-01-01' group by u.id, u.name having count(o.id) > 3 order by orders desc limit 10;",
  html: '<div class="card"><h2>Title</h2><p>Some <b>bold</b> text and a <a href="#">link</a>.</p><ul><li>One</li><li>Two</li></ul></div>',
  css: '.card{margin:0 auto;padding:16px;color:#333}.card>h2{font-size:1.5rem;margin:0}@media (max-width:600px){.card{padding:8px}}',
};

@Component({
  selector: 'app-format-page',
  imports: [FullscreenToggle, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './format-page.html',
  styleUrl: './format-page.scss',
})
export class FormatPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  private seq = 0;

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'diff', label: 'JSON diff' }, { id: 'sql', label: 'SQL' }, { id: 'html', label: 'HTML' }, { id: 'css', label: 'CSS' },
  ];
  protected readonly dialects = DIALECTS;
  protected readonly mode = signal<Mode>('diff');
  protected readonly indent = signal<2 | 4 | 'tab'>(2);
  protected readonly dialect = signal('sql');
  protected readonly keywordCase = signal<'upper' | 'lower' | 'preserve'>('upper');
  protected readonly cssFlavor = signal<'css' | 'scss' | 'less'>('css');
  protected readonly copied = signal(false);

  protected readonly left = signal('{\n  "name": "Morph",\n  "tools": 22,\n  "tags": ["a", "b"]\n}');
  protected readonly right = signal('{\n  "name": "Morph",\n  "tools": 26,\n  "tags": ["a"],\n  "beta": true\n}');
  protected readonly diff = signal<{ result: JsonDiff | null; error: string | null }>({ result: null, error: null });

  protected readonly code = signal<Record<Language, string>>({ ...SAMPLES });
  protected readonly out = signal<{ text: string; error: string | null; busy: boolean }>({ text: '', error: null, busy: false });

  constructor() {
    const h = this.handoff.take('format');
    if (h) { this.left.set(h.text); this.right.set(''); } // do not compare against the built-in sample
    effect(() => {
      if (this.mode() !== 'diff') return;
      const l = this.left(), r = this.right();
      try {
        this.diff.set({ result: diffJson(parseSide(l, 'left'), parseSide(r, 'right')), error: null });
      } catch (e) {
        this.diff.set({ result: null, error: e instanceof DiffError ? e.message : 'Could not compare these.' });
      }
    });
    effect((onCleanup) => {
      const mode = this.mode();
      if (mode === 'diff') {
        ++this.seq;
        this.out.set({ text: '', error: null, busy: false });
        return;
      }
      const opts: FormatOptions = { language: mode, indent: this.indent(), dialect: this.dialect(), keywordCase: this.keywordCase(), cssFlavor: this.cssFlavor() };
      const text = this.code()[mode];
      const id = ++this.seq;
      if (text.trim() === '') {
        this.out.set({ text: '', error: null, busy: false });
        return;
      }
      this.out.set({ text: '', error: null, busy: true }); // never show another language's output
      const t = setTimeout(async () => {
        try {
          const formatted = await formatCode(text, opts);
          if (id === this.seq) this.out.set({ text: formatted, error: null, busy: false });
        } catch (e) {
          if (id === this.seq) this.out.set({ text: '', error: e instanceof Error ? e.message : 'Could not format this.', busy: false });
        }
      }, 250);
      onCleanup(() => clearTimeout(t));
    });
  }

  protected current(): string {
    const m = this.mode();
    return m === 'diff' ? '' : this.code()[m];
  }

  protected setCode(v: string) {
    const m = this.mode();
    if (m !== 'diff') this.code.update((c) => ({ ...c, [m]: v }));
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.copied.set(false);
  }

  /** Paths and values are the user's own text: only the two fixed notes are translated. */
  protected shown(s: string): string {
    return s === '(whole document)' || s === '(nested too deeply to show)' ? this.i18n.t(s) : s;
  }

  protected symbol(k: string) {
    return k === 'added' ? '+' : k === 'removed' ? '−' : '~';
  }

  protected async copy() {
    const m = this.mode();
    const text = m === 'diff' ? this.diffText() : this.out().text;
    await copyText(text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'format', converter: m === 'diff' ? 'json-diff' : `format-${m}`, inputExt: m === 'diff' ? 'json' : m, sizeBytes: m === 'diff' ? this.left().length + this.right().length : this.current().length });
  }

  private diffText(): string {
    const r = this.diff().result;
    if (!r) return '';
    return r.changes.map((c) => `${this.symbol(c.kind)} ${c.path}${c.before !== undefined ? ` ${c.before}` : ''}${c.after !== undefined ? ` → ${c.after}` : ''}`).join('\n');
  }
}
