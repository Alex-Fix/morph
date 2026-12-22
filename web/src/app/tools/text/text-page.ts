import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { splitRegex } from '../../core/detect/detect';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { Handoff } from '../../core/handoff/handoff';
import { ResultOffer } from '../../core/extension/result-offer';
import { StatsService } from '../../core/stats/stats.service';
import { DiffError, diffLines, sideBySide, summary } from './diff';
import { formatTable, parseTable, TableAlign, TableError, TableFormat } from './table';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { Match, validFlags } from './regex';
import { GlobError, GlobOptions, GlobResult, MAX_PATHS, runGlobs } from './glob';
import { explainRegex, PRESETS, redosRisk } from './regex-explain';
import { REGEX_RUNNER } from './regex-runner';
import { CaseKind, convertCase, readability, stats } from './text';
import { UnicodeTool } from './unicode-tool';
import { TestDataTool } from './testdata-tool';

const DEBOUNCE_MS = 250;
/** Rendering thousands of rows is what freezes the page, so the list is capped. */
const MAX_ROWS = 600;
const REGEX_TIMEOUT_MS = 2000;

type Mode = 'diff' | 'regex' | 'glob' | 'case' | 'count' | 'unicode' | 'data' | 'table';

@Component({
  selector: 'app-text-page',
  imports: [FullscreenToggle, FormsModule, UnicodeTool, TestDataTool],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './text-page.html',
  styleUrl: './text-page.scss',
})
export class TextPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  private readonly runner = inject(REGEX_RUNNER);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'diff', label: 'Diff' },
    { id: 'regex', label: 'Regex' },
    { id: 'glob', label: 'Glob' },
    { id: 'case', label: 'Case' },
    { id: 'count', label: 'Count' },
    { id: 'unicode', label: 'Unicode' },
    { id: 'data', label: 'Test data' },
    { id: 'table', label: 'Table' },
  ];
  protected readonly cases: readonly { id: CaseKind; label: string }[] = [
    { id: 'camel', label: 'camelCase' },
    { id: 'pascal', label: 'PascalCase' },
    { id: 'snake', label: 'snake_case' },
    { id: 'kebab', label: 'kebab-case' },
    { id: 'constant', label: 'CONSTANT_CASE' },
    { id: 'title', label: 'Title Case' },
    { id: 'sentence', label: 'Sentence case' },
    { id: 'upper', label: 'UPPER' },
    { id: 'lower', label: 'lower' },
    { id: 'slug', label: 'url-slug' },
  ];

  protected readonly mode = signal<Mode>('diff');
  protected readonly copied = signal(false);

  // diff
  protected readonly left = signal('');
  protected readonly right = signal('');
  private readonly leftD = signal('');
  private readonly rightD = signal('');
  protected readonly diffView = signal<'unified' | 'side'>('unified');
  protected readonly sideRows = computed(() => (this.diffView() === 'side' ? sideBySide(this.diff().lines) : []));
  protected readonly diff = computed(() => {
    try {
      const lines = diffLines(this.leftD(), this.rightD());
      return { lines: lines.slice(0, MAX_ROWS), hidden: Math.max(0, lines.length - MAX_ROWS), ...summary(lines), error: null as string | null };
    } catch (e) {
      return { lines: [], hidden: 0, added: 0, removed: 0, error: e instanceof DiffError ? e.message : 'Something went wrong.' };
    }
  });

  // table builder
  protected readonly tableInput = signal('Name,Role,City\nAda,Engineer,London\nLin,Designer,Taipei');
  protected readonly tableFormat = signal<TableFormat>('markdown');
  protected readonly tableHeader = signal(true);
  protected readonly tableAlign = signal<TableAlign>('left');
  protected readonly table = computed(() => {
    try {
      const rows = parseTable(this.tableInput());
      return { text: formatTable(rows, this.tableFormat(), this.tableHeader(), this.tableAlign()), rows: rows.length, cols: rows[0]?.length ?? 0, error: null as string | null };
    } catch (e) {
      return { text: '', rows: 0, cols: 0, error: e instanceof TableError ? e.message : 'Something went wrong.' };
    }
  });

  // regex
  protected readonly pattern = signal('');
  protected readonly flags = signal('');
  protected readonly sample = signal('');
  protected readonly regex = signal<{ matches: Match[]; truncated: boolean; error: string | null; busy: boolean }>({ matches: [], truncated: false, error: null, busy: false });

  protected readonly presets = PRESETS;
  protected readonly explanation = computed(() => explainRegex(this.pattern()));
  protected readonly risk = computed(() => redosRisk(this.pattern()));

  protected usePreset(id: string) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    this.pattern.set(p.pattern);
    this.flags.set(validFlags(p.flags));
    this.sample.set(p.sample);
  }

  // glob
  protected readonly globPatterns = signal('src/**/*.ts\n!**/*.spec.ts\n*.{json,md}');
  protected readonly globPaths = signal('src/app/app.ts\nsrc/app/app.spec.ts\nsrc/main.ts\npackage.json\nREADME.md\n.env\nnode_modules/x/index.js');
  protected readonly globDot = signal(false);
  protected readonly globCase = signal(true);
  protected readonly globBase = signal(false);
  protected readonly maxPaths = MAX_PATHS;
  protected readonly glob = computed<{ r: GlobResult | null; error: string | null }>(() => {
    const o: GlobOptions = { dot: this.globDot(), caseSensitive: this.globCase(), matchBase: this.globBase() };
    try { return { r: runGlobs(this.globPatterns(), this.globPaths(), o), error: null }; }
    catch (e) { return { r: null, error: e instanceof GlobError ? e.message : 'Something went wrong.' }; }
  });

  // case + count share one text box
  protected readonly text = signal('');
  protected readonly kind = signal<CaseKind>('camel');
  protected readonly converted = computed(() => convertCase(this.text(), this.kind()));
  protected readonly counts = computed(() => stats(this.text()));
  protected readonly read = computed(() => readability(this.text()));

  constructor() {
    const h = this.handoff.take('text');
    if (h) {
      const re = h.mode === 'regex' ? splitRegex(h.text.trim()) : null;
      if (re) {
        // A /pattern/flags selection from the browser extension: it goes into the pattern box of the Regex tab.
        this.pattern.set(re.pattern);
        this.flags.set(validFlags(re.flags));
        this.mode.set('regex');
      } else {
        this.text.set(h.text);
        this.mode.set(h.mode === 'count' ? 'count' : 'case');
      }
    }
    // Only the case change is a replacement for the text; the other modes make reports or tables.
    inject(ResultOffer).offer('text', () => (this.mode() === 'case' ? this.converted() : ''));
    // Debounce the heavy tools so typing stays responsive.
    effect((onCleanup) => {
      const l = this.left(), r = this.right();
      const t = setTimeout(() => { this.leftD.set(l); this.rightD.set(r); }, DEBOUNCE_MS);
      onCleanup(() => clearTimeout(t));
    });
    // A user pattern can take exponential time, so it runs in a worker that is stopped after a timeout.
    effect((onCleanup) => {
      const job = { pattern: this.pattern(), flags: this.flags(), text: this.sample() };
      const ctl = new AbortController();
      untracked(() => this.regex.update((s) => ({ ...s, busy: job.pattern !== '' })));
      let limit: ReturnType<typeof setTimeout> | undefined;
      const timer = setTimeout(() => {
        this.runner.run(job, { signal: ctl.signal }).then(
          (r) => { clearTimeout(limit); this.regex.set({ ...r, error: null, busy: false }); },
          (e) => { clearTimeout(limit); if (!(e instanceof ToolAbortedError)) this.regex.set({ matches: [], truncated: false, error: e instanceof Error ? e.message : 'Something went wrong.', busy: false }); },
        );
        limit = setTimeout(() => {
          ctl.abort();
          this.regex.set({ matches: [], truncated: false, error: 'This pattern is taking too long on this text, so it was stopped. It may backtrack heavily; try a simpler pattern.', busy: false });
        }, REGEX_TIMEOUT_MS);
      }, DEBOUNCE_MS);
      onCleanup(() => { clearTimeout(timer); clearTimeout(limit); ctl.abort(); });
    });
    this.destroyRef.onDestroy(() => (this.runner as { dispose?: () => void }).dispose?.());
  }

  protected setFlag(f: string, on: boolean) {
    const cur = this.flags().split('').filter((x) => x !== f);
    this.flags.set(validFlags((on ? [...cur, f] : cur).join('')));
  }

  protected hasFlag(f: string) {
    return this.flags().includes(f);
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.copied.set(false);
  }

  protected async copy(value: string) {
    await copyText(value);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'text', converter: this.mode(), inputExt: 'txt', sizeBytes: value.length });
  }
}
