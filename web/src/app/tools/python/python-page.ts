import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CodeEditor } from '../../core/code-editor/code-editor';
import { CodeView } from '../../core/code-editor/code-view';
import { EditorPrefs } from '../../core/code-editor/editor-prefs.service';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { acceptDataFiles, dataFileName } from '../../core/sandbox/sandbox-files';
import { formatBytes, formatSeconds } from '../../core/sandbox/sandbox-format';
import { OutFile, utf8Length } from '../../core/sandbox/sandbox-model';
import { OutputLog, parseWorkerEvent } from '../../core/sandbox/sandbox-output';
import { DEFAULT_TIME_LIMIT, parseTimeLimit, TIME_LIMITS } from '../../core/sandbox/time-limit';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { PYODIDE_BASE, PYODIDE_TOTAL_BYTES } from './python-assets';
import { missingModule } from './python-errors';
import { EXAMPLES } from './python-examples';
import { PythonJob, PythonResult } from './python-job';
import { LIMITS, RunResult } from './python-model';
import { PYTHON_RUNNER } from './python-runner';
import { ResultArea, resultView } from '../../shared/result-view';

type Phase = 'idle' | 'loading' | 'running';
type Outcome =
  | { kind: 'none' }
  | { kind: 'done'; ms: number; exitCode?: number }
  | { kind: 'error'; ms: number }
  | { kind: 'stopped' }
  | { kind: 'timeout'; seconds: number }
  | { kind: 'failed'; message: string };

interface Attached { name: string; file: File }
interface Download { name: string; url: string; size: number }

const OUTPUT_NAME = 'python-output.txt';

/**
 * Python sandbox: run a snippet with Pyodide (CPython on WebAssembly) in a Web Worker on this device. The code gets no
 * network. Stop and the time limit terminate the worker; the next run starts a fresh interpreter. Nothing is stored:
 * the code, the input and the output live in this tab only.
 */
@Component({
  selector: 'app-python-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CodeEditor, CodeView, ResultArea],
  templateUrl: './python-page.html',
  styleUrl: './python-page.scss',
})
export class PythonPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  protected readonly prefs = inject(EditorPrefs);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(PYTHON_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;
  private frame: number | undefined;
  private stick = true;

  protected readonly limits = LIMITS;
  protected readonly bytes = formatBytes;
  protected readonly examples = EXAMPLES;
  protected readonly timeLimits = TIME_LIMITS;
  protected readonly runtimeSize = formatBytes(PYODIDE_TOTAL_BYTES);
  protected readonly noticeUrl = `${PYODIDE_BASE}NOTICE.txt`;

  protected readonly code = signal(EXAMPLES[0].code);
  protected readonly stdin = signal('');
  protected readonly limit = signal<string>(DEFAULT_TIME_LIMIT);
  protected readonly exampleId = signal<string>('');
  protected readonly phase = signal<Phase>('idle');
  protected readonly progress = signal(0);
  /** Whole seconds the code has been running, shown next to the status (not announced). */
  protected readonly elapsed = signal(0);
  /** True once the runtime has loaded in the current worker; false again after Stop or the time limit. */
  protected readonly loaded = signal(false);
  protected readonly outcome = signal<Outcome>({ kind: 'none' });
  protected readonly error = signal<string | null>(null);
  protected readonly note = signal<string | null>(null);
  protected readonly value = signal<string | null>(null);
  protected readonly traceback = signal<string | null>(null);
  protected readonly missing = signal<string | null>(null);
  protected readonly truncated = signal(false);
  protected readonly attached = signal<Attached[]>([]);
  protected readonly downloads = signal<Download[]>([]);
  protected readonly skipped = signal(0);
  protected readonly copied = signal(false);
  protected readonly more = signal(false);

  private readonly log = new OutputLog();
  private readonly version = signal(0);
  protected readonly segments = computed(() => (this.version(), [...this.log.list]));
  protected readonly hasOutput = computed(() => (this.version(), this.log.length > 0));
  /** Why the output was cut, or nothing. The worker reports its own limit; the log also cuts, and does so for a stopped run too. */
  protected readonly cutNote = computed(() => {
    this.version();
    if (this.log.tooManySegments) return this.i18n.t('The output was cut: it switched between normal and error output too many times.');
    return this.truncated() || this.log.truncated ? this.i18n.t('The output was cut at 1,000,000 characters.') : '';
  });

  protected readonly sourceBytes = computed(() => utf8Length(this.code()));
  protected readonly tooBig = computed(() => this.sourceBytes() > LIMITS.maxSourceBytes);
  protected readonly stdinTooBig = computed(() => this.stdin().length > LIMITS.maxStdinChars);
  protected readonly canRun = computed(() => this.phase() === 'idle' && this.code().trim() !== '' && !this.tooBig() && !this.stdinTooBig());
  protected readonly attachedBytes = computed(() => this.attached().reduce((n, a) => n + a.file.size, 0));
  protected readonly limitSeconds = computed(() => parseTimeLimit(this.limit()) / 1000);

  /** What the status line says. Always in the page (a live region), so a screen reader announces each change. */
  protected readonly status = computed(() => {
    const p = this.phase();
    if (p === 'loading' && this.progress() >= 1) return this.i18n.t('Starting Python…');
    if (p === 'loading') return this.i18n.t('Loading Python… {n}%', { n: Math.round(this.progress() * 100) });
    if (p === 'running') return this.i18n.t('Running…');
    const o = this.outcome();
    const cut = this.cutNote();
    return cut ? `${this.outcomeText(o)} ${cut}` : this.outcomeText(o);
  });

  /** The outcome in one or two words for the output header, or nothing before the first run and while running. */
  protected readonly badge = computed(() => {
    if (this.phase() !== 'idle') return null;
    const o = this.outcome();
    switch (o.kind) {
      case 'none': return null;
      case 'done': return o.exitCode ? { mark: '✗', text: this.i18n.t('Failed') } : { mark: '✓', text: this.i18n.t('Done') };
      case 'stopped': return { mark: '■', text: this.i18n.t('Stopped.') };
      case 'timeout': return { mark: '■', text: this.i18n.t('Time limit') };
      default: return { mark: '✗', text: this.i18n.t('Failed') };
    }
  });

  private outcomeText(o: Outcome): string {
    switch (o.kind) {
      case 'none': return this.i18n.t('Ready.');
      case 'done': return o.exitCode ? this.i18n.t('Finished with exit code {code} in {time}.', { code: o.exitCode, time: this.seconds(o.ms) }) : this.i18n.t('Finished in {time}.', { time: this.seconds(o.ms) });
      case 'error': return this.i18n.t('Finished with an error in {time}.', { time: this.seconds(o.ms) });
      case 'stopped': return this.i18n.t('Stopped.');
      case 'timeout': return this.i18n.t('Stopped: the time limit of {n} s was reached.', { n: o.seconds });
      case 'failed': return o.message;
    }
  }

  /** A duration with the unit of the language ("0.12 s", "0,12 с"). */
  private seconds(ms: number): string {
    return formatSeconds(ms, (n) => this.i18n.t('{n} s', { n }));
  }

  private readonly runButton = viewChild<ElementRef<HTMLButtonElement>>('runButton');
  private readonly stopButton = viewChild<ElementRef<HTMLButtonElement>>('stopButton');
  private readonly outBox = viewChild<ElementRef<HTMLElement>>('outBox');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopTimer();
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      this.abort?.abort();
      this.runner.dispose();
      this.dropDownloads();
    });
    const held = inject(Handoff).take('python');
    if (held) {
      if (utf8Length(held.text) > LIMITS.maxSourceBytes) this.error.set(this.i18n.t('This file is longer than 200 KB, which is the most the sandbox runs.'));
      else this.code.set(held.text);
    }
  }

  // ---- editor and examples

  protected onExample(id: string) {
    const ex = EXAMPLES.find((e) => e.id === id);
    this.exampleId.set(id);
    if (!ex) return;
    const current = this.code();
    const isKnown = current.trim() === '' || EXAMPLES.some((e) => e.code === current);
    if (!isKnown && !this.doc.defaultView?.confirm(this.i18n.t('Replace the code in the editor with this example?'))) {
      this.exampleId.set('');
      return;
    }
    this.code.set(ex.code);
    this.stdin.set(ex.stdin ?? '');
    if (ex.stdin) this.more.set(true);
  }

  protected onKey(ev: KeyboardEvent) {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
      ev.preventDefault();
      void this.run();
    }
  }

  // ---- files

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const list = Array.from(input.files ?? []);
    input.value = '';
    this.error.set(null);
    const have = this.attached().map((a) => ({ name: a.name, size: a.file.size }));
    const { accepted, rejected, reason } = acceptDataFiles(have, list.map((f) => ({ name: f.name, size: f.size })));
    const taken = new Set(this.attached().map((a) => a.name));
    const add: Attached[] = [];
    for (const f of list) {
      if (!accepted.some((a) => a.name === f.name && a.size === f.size)) continue;
      const name = dataFileName(f.name, taken);
      taken.add(name);
      add.push({ name, file: f });
    }
    this.attached.update((a) => [...a, ...add]);
    if (add.length > 0) this.more.set(true);
    if (rejected > 0) {
      this.note.set(
        reason === 'too_many' ? this.i18n.t('At most {n} files can be added.', { n: LIMITS.maxInputFiles })
        : reason === 'too_big' ? this.i18n.t('A file is larger than {size}, which is the most for one file.', { size: formatBytes(LIMITS.maxInputFileBytes) })
        : this.i18n.t('The files together are larger than {size}.', { size: formatBytes(LIMITS.maxInputTotalBytes) }),
      );
    } else this.note.set(null);
  }

  protected removeFile(a: Attached) {
    this.attached.update((l) => l.filter((x) => x !== a));
  }

  // ---- running

  /** `clicked`: Run was pressed, not the shortcut in the editor. */
  protected async run(clicked = false) {
    if (!this.canRun()) return;
    const source = this.code();
    const fromButton = this.doc.activeElement === this.runButton()?.nativeElement;
    if (clicked) this.view.start();
    this.error.set(null);
    this.note.set(null);
    this.value.set(null);
    this.traceback.set(null);
    this.missing.set(null);
    this.truncated.set(false);
    this.skipped.set(0);
    this.dropDownloads();
    this.log.clear();
    this.bump();
    this.stick = true;
    this.outcome.set({ kind: 'none' });
    this.progress.set(0);
    this.elapsed.set(0);
    this.phase.set(this.loaded() ? 'running' : 'loading');
    const abort = (this.abort = new AbortController());
    let timedOut = false;
    const limitMs = parseTimeLimit(this.limit());
    if (fromButton) setTimeout(() => this.stopButton()?.nativeElement.focus());

    const sizeBytes = utf8Length(source);
    try {
      const files = await Promise.all(this.attached().map(async (a) => ({ name: a.name, data: await a.file.arrayBuffer() })));
      if (abort.signal.aborted) throw new ToolAbortedError();
      const job: PythonJob = { op: 'run', source, stdin: this.stdin(), files };
      const out: PythonResult = await this.runner.run(job, {
        signal: abort.signal,
        onProgress: (f) => this.progress.set(f),
        onEvent: (data) => {
          const ev = parseWorkerEvent(data);
          if (!ev) return;
          if (ev.type === 'output') {
            this.log.append(ev.stream, ev.text);
            this.schedule();
          } else if (ev.phase === 'running') {
            this.loaded.set(true);
            this.phase.set('running');
            this.ticker ??= setInterval(() => this.elapsed.update((n) => n + 1), 1000);
            // The time limit counts from here: loading the runtime does not use it up.
            if (limitMs > 0 && this.timer === undefined) {
              this.timer = setTimeout(() => {
                timedOut = true;
                abort.abort();
              }, limitMs);
            }
          }
        },
      });
      if (out.op === 'done') this.finish(out.result, sizeBytes);
    } catch (e) {
      this.stopTimer();
      if (e instanceof ToolAbortedError) {
        this.loaded.set(false);
        this.outcome.set(timedOut ? { kind: 'timeout', seconds: limitMs / 1000 } : { kind: 'stopped' });
        // A stop is the visitor's own choice; only the time limit is counted.
        if (timedOut) void this.stats.record({ tool: 'python', converter: 'python', inputExt: 'py', sizeBytes, error: Object.assign(new Error('timeout'), { kind: 'timeout' }) });
      } else {
        const kind = e instanceof ToolError ? e.kind : 'unexpected';
        if (kind === 'engine_crash' || kind === 'worker_crash' || kind === 'load_failed' || kind === 'unexpected') {
          this.runner.dispose();
          this.loaded.set(false);
        }
        const known = e instanceof ToolError && kind !== 'unexpected';
        const message = known ? this.i18n.t(e.message) : this.i18n.t('The code could not be run.');
        this.outcome.set({ kind: 'failed', message });
        this.error.set(message);
        // Only the kind goes into statistics.
        void this.stats.record({ tool: 'python', converter: 'python', inputExt: 'py', sizeBytes, error: Object.assign(new Error(kind), { kind }) });
      }
    } finally {
      this.stopTimer();
      this.abort = null;
      this.phase.set('idle');
      this.flush();
      const active = this.doc.activeElement;
      if (fromButton && (active === this.stopButton()?.nativeElement || active === this.doc.body)) setTimeout(() => this.runButton()?.nativeElement.focus({ preventScroll: true }));
      // The focus stays on Run, to change the code and run again; the output, or why nothing ran, only comes into view.
      if (clicked) {
        if (this.error()) this.view.error();
        else this.view.scroll();
      }
    }
  }

  protected stop() {
    this.abort?.abort();
  }

  private finish(r: RunResult, sizeBytes: number) {
    this.truncated.set(r.truncated);
    if (r.restart) {
      // The code changed something the reset cannot undo: the next run starts in a fresh worker (about 2 s longer).
      this.runner.dispose();
      this.loaded.set(false);
    }
    if (r.truncated) this.log.markTruncated();
    this.value.set(r.value ?? null);
    this.skipped.set(r.skippedFiles);
    if (r.files.length > 0) this.downloads.set(r.files.map((f) => this.toDownload(f)));
    if (r.status === 'error') {
      this.traceback.set(r.error ?? '');
      this.missing.set(missingModule(r.error ?? ''));
      this.outcome.set({ kind: 'error', ms: r.ms });
      // The kind only: the traceback and the module names are the visitor's content.
      void this.stats.record({ tool: 'python', converter: 'python', inputExt: 'py', sizeBytes, error: Object.assign(new Error('python_error'), { kind: 'python_error' }) });
    } else {
      this.outcome.set({ kind: 'done', ms: r.ms, exitCode: r.status === 'exit' ? r.exitCode : undefined });
      void this.stats.record({ tool: 'python', converter: 'python', inputExt: 'py', sizeBytes });
    }
  }

  private stopTimer() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.ticker !== undefined) clearInterval(this.ticker);
    this.ticker = undefined;
  }

  // ---- output

  /** The page redraws the output at most once per frame, however fast text arrives. */
  private schedule() {
    if (this.frame !== undefined) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      this.flush();
    });
  }

  private flush() {
    this.bump();
    const box = this.outBox()?.nativeElement;
    if (box && this.stick) setTimeout(() => (box.scrollTop = box.scrollHeight));
  }

  private bump() {
    this.version.update((v) => v + 1);
  }

  protected onScroll(ev: Event) {
    const el = ev.target as HTMLElement;
    this.stick = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  }

  protected clearOutput() {
    if (!this.hasAnyOutput()) return;
    this.log.clear();
    this.outcome.set({ kind: 'none' });
    this.truncated.set(false);
    this.value.set(null);
    this.traceback.set(null);
    this.missing.set(null);
    this.bump();
  }

  /** The text that is copied or saved: the output, then the error. */
  private outputText(): string {
    const tb = this.traceback();
    return this.log.text + (tb ? (this.log.text && !this.log.text.endsWith('\n') ? '\n' : '') + tb + '\n' : '');
  }

  protected hasAnyOutput(): boolean {
    return this.hasOutput() || !!this.traceback() || this.value() !== null;
  }

  protected async copy() {
    if (!this.hasAnyOutput()) return;
    try {
      await copyText(this.outputText());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.note.set(this.i18n.t('Could not copy. Select the text and copy it yourself.'));
    }
  }

  protected downloadOutput() {
    if (!this.hasAnyOutput()) return;
    const url = URL.createObjectURL(new Blob([this.outputText()], { type: 'text/plain;charset=utf-8' }));
    const a = this.doc.createElement('a');
    a.href = url;
    a.download = OUTPUT_NAME;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private toDownload(f: OutFile): Download {
    return { name: f.name, url: URL.createObjectURL(f.blob), size: f.blob.size };
  }

  private dropDownloads() {
    for (const d of this.downloads()) URL.revokeObjectURL(d.url);
    this.downloads.set([]);
  }
}
