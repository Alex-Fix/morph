import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { SendTo } from '../../shared/send-to';
import { JQ_RUNNER } from './jq-runner';
import { Example, JQ_EXAMPLES, JSONPATH_EXAMPLES, JqResult, MAX_RESULTS, QueryError, SAMPLE, parseInput, runJsonPath } from './query';

type Mode = 'jsonpath' | 'jq';
const DEBOUNCE_MS = 250;
/** A jq program can loop forever, so it runs in a worker that is stopped after this long. */
const JQ_TIMEOUT_MS = 4000;

/** Messages that end in the engine's own wording: the start is translated, the detail stays as it is. */
const PREFIXED: readonly { re: RegExp; key: string }[] = [
  { re: /^Not valid JSON: (?<detail>.*)$/s, key: 'Not valid JSON: {detail}' },
  { re: /^Not a valid JSONPath: (?<detail>.*)$/s, key: 'Not a valid JSONPath: {detail}' },
];

interface Outcome { text: string; count: number | null; note: string; error: string | null; busy: boolean }
const IDLE: Outcome = { text: '', count: null, note: '', error: null, busy: false };

@Component({
  selector: 'app-query-page',
  imports: [FormsModule, SendTo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './query-page.html',
  styleUrl: './query-page.scss',
})
export class QueryPage {
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  private readonly runner = inject(JQ_RUNNER);
  protected readonly i18n = inject(I18n);

  protected readonly mode = signal<Mode>('jsonpath');
  protected readonly input = signal(SAMPLE);
  protected readonly query = signal(JSONPATH_EXAMPLES[0].query);
  protected readonly showPaths = signal(false);
  protected readonly compact = signal(false);
  protected readonly rawOut = signal(false);
  protected readonly sortKeys = signal(false);
  protected readonly slurp = signal(false);
  protected readonly copied = signal(false);
  protected readonly outcome = signal<Outcome>(IDLE);
  /** The engine is downloaded the first time a jq program runs; this says so while it happens. */
  protected readonly engineLoaded = signal(false);

  private readonly inputD = signal(SAMPLE);
  private readonly queryD = signal(this.query());

  protected readonly examples = computed<readonly Example[]>(() => (this.mode() === 'jq' ? JQ_EXAMPLES : JSONPATH_EXAMPLES));
  protected readonly errorText = computed(() => {
    const e = this.outcome().error;
    if (!e) return '';
    for (const { re, key } of PREFIXED) {
      const g = re.exec(e)?.groups;
      if (g) return this.i18n.t(key, g);
    }
    return this.i18n.t(e);
  });

  constructor() {
    const h = this.handoff.take('query');
    if (h) { this.input.set(h.text); this.inputD.set(h.text); }
    // Debounce typing so every keystroke does not start a query.
    effect((onCleanup) => {
      const i = this.input(), q = this.query();
      const t = setTimeout(() => { this.inputD.set(i); this.queryD.set(q); }, DEBOUNCE_MS);
      onCleanup(() => clearTimeout(t));
    });
    effect((onCleanup) => {
      const mode = this.mode(), i = this.inputD(), q = this.queryD();
      const showPaths = this.showPaths(), compact = this.compact(), raw = this.rawOut(), sortKeys = this.sortKeys(), slurp = this.slurp();
      if (mode === 'jsonpath') {
        untracked(() => this.outcome.set(this.jsonPath(i, q, showPaths)));
        return;
      }
      const ctl = new AbortController();
      untracked(() => this.outcome.update((o) => ({ ...o, busy: true, error: null })));
      const limit = setTimeout(() => {
        ctl.abort();
        this.outcome.set({ ...IDLE, error: 'This program is taking too long, so it was stopped. It may loop without end.' });
      }, JQ_TIMEOUT_MS);
      this.runner.run({ input: i, query: q, compact, raw, sortKeys, slurp }, { signal: ctl.signal }).then(
        (r: JqResult) => {
          clearTimeout(limit);
          this.engineLoaded.set(true);
          this.outcome.set({ text: r.text, count: r.text === '' ? 0 : r.text.split('\n').length, note: r.truncated ? 'The output is long, so only the start is shown.' : r.warnings, error: null, busy: false });
        },
        (e: unknown) => {
          clearTimeout(limit);
          if (e instanceof ToolAbortedError) return;
          this.outcome.set({ ...IDLE, error: e instanceof Error ? e.message : 'Something went wrong.' });
        },
      );
      onCleanup(() => { clearTimeout(limit); ctl.abort(); });
    });
    inject(DestroyRef).onDestroy(() => (this.runner as { dispose?: () => void }).dispose?.());
  }

  private jsonPath(input: string, path: string, showPaths: boolean): Outcome {
    try {
      const r = runJsonPath(parseInput(input), path);
      const text = showPaths ? r.paths.join('\n') : JSON.stringify(r.values, null, 2);
      return { text, count: r.total, note: r.total > MAX_RESULTS ? 'Only the first 1,000 matches are shown.' : '', error: null, busy: false };
    } catch (e) {
      if (e instanceof QueryError) return { ...IDLE, error: e.message };
      return { ...IDLE, error: 'Something went wrong.' };
    }
  }

  protected setMode(m: Mode) {
    if (m === this.mode()) return;
    this.mode.set(m);
    this.query.set((m === 'jq' ? JQ_EXAMPLES : JSONPATH_EXAMPLES)[0].query);
    this.queryD.set(this.query());
    this.outcome.set(IDLE);
  }

  protected useExample(q: string) {
    if (q) { this.query.set(q); this.queryD.set(q); }
  }

  protected async copy() {
    await copyText(this.outcome().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'query', converter: this.mode(), inputExt: 'json', sizeBytes: this.input().length });
  }
}
