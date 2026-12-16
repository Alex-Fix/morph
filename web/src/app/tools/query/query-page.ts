import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { SendTo } from '../../shared/send-to';
import { QUERY_RUNNER } from './jq-runner';
import { Example, JQ_EXAMPLES, JSONPATH_EXAMPLES, QueryJob, QueryResult, SAMPLE } from './query';

type Mode = 'jsonpath' | 'jq';
const DEBOUNCE_MS = 250;
/** A query can loop or backtrack forever, so it runs in a worker that is stopped after this long (counted from when the engine is ready). */
const RUN_TIMEOUT_MS = 4000;
/** Downloading the jq engine on a slow link may take a while; give up after this. */
const LOAD_TIMEOUT_MS = 60_000;

/** Messages that end in the engine's own wording: the start is translated, the detail stays as it is. */
const PREFIXED: readonly { re: RegExp; key: string }[] = [
  { re: /^Not valid JSON: (?<detail>.*)$/s, key: 'Not valid JSON: {detail}' },
  { re: /^Not a valid JSONPath: (?<detail>.*)$/s, key: 'Not a valid JSONPath: {detail}' },
];

interface Outcome { text: string; count: number | null; note: string; warnings: string; error: string | null; busy: boolean }
const MAX_MATCHES_SHOWN = 1000;
const IDLE: Outcome = { text: '', count: null, note: '', warnings: '', error: null, busy: false };

@Component({
  selector: 'app-query-page',
  imports: [FullscreenToggle, FormsModule, SendTo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './query-page.html',
  styleUrl: './query-page.scss',
})
export class QueryPage {
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  private readonly runner = inject(QUERY_RUNNER);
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
    // Run the current settings. Only one job is in the worker at a time; changes made meanwhile wait for the latest one.
    effect(() => {
      const mode = this.mode(), input = this.inputD(), query = this.queryD();
      const showPaths = this.showPaths(), compact = this.compact(), raw = this.rawOut(), sortKeys = this.sortKeys(), slurp = this.slurp();
      const job: QueryJob = mode === 'jsonpath' ? { kind: 'jsonpath', input, query, showPaths } : { kind: 'jq', input, query, compact, raw, sortKeys, slurp };
      untracked(() => this.submit(job));
    });
    inject(DestroyRef).onDestroy(() => (this.runner as { dispose?: () => void }).dispose?.());
  }

  private running = false;
  private waiting: QueryJob | undefined;
  private latest = 0;

  private submit(job: QueryJob) {
    this.latest++;
    this.outcome.update((o) => ({ ...o, busy: true }));
    if (this.running) { this.waiting = job; return; }
    this.run(job, this.latest);
  }

  private run(job: QueryJob, id: number) {
    this.running = true;
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = '';
    const limit = (ms: number, message: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => { timedOut = message; ctl.abort(); }, ms);
    };
    const loading = job.kind === 'jq' && !this.engineLoaded();
    limit(loading ? LOAD_TIMEOUT_MS : RUN_TIMEOUT_MS, loading ? 'Could not load the jq engine. It needs a connection the first time, and is saved for offline use after that.' : 'This query is taking too long, so it was stopped. It may loop without end.');
    this.runner.run(job, { signal: ctl.signal, onProgress: () => { this.engineLoaded.set(true); limit(RUN_TIMEOUT_MS, 'This query is taking too long, so it was stopped. It may loop without end.'); } }).then(
      (r) => this.finish(id, this.outcomeOf(job, r)),
      (e: unknown) => {
        const message = timedOut || (job.kind === 'jq' && !this.engineLoaded() ? 'Could not load the jq engine. It needs a connection the first time, and is saved for offline use after that.' : e instanceof Error && !(e instanceof ToolAbortedError) ? e.message : 'Something went wrong.');
        this.finish(id, { ...IDLE, error: message });
      },
    ).finally(() => {
      clearTimeout(timer);
      this.running = false;
      const next = this.waiting;
      this.waiting = undefined;
      if (next) this.run(next, this.latest);
    });
  }

  private finish(id: number, o: Outcome) {
    if (id === this.latest) this.outcome.set(o);
  }

  private outcomeOf(job: QueryJob, r: QueryResult): Outcome {
    const note = r.truncated ? (job.kind === 'jsonpath' && (r.count ?? 0) > MAX_MATCHES_SHOWN ? 'Only the first 1,000 matches are shown.' : 'The output is long, so only the start is shown.') : '';
    return { text: r.text, count: r.count, note, warnings: r.warnings, error: r.error || null, busy: false };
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
