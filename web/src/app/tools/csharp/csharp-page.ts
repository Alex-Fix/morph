import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CodeEditor } from '../../core/code-editor/code-editor';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { acceptDataFiles, dataFileName } from '../../core/sandbox/sandbox-files';
import { formatBytes, formatSeconds } from '../../core/sandbox/sandbox-format';
import { OutFile, utf8Length } from '../../core/sandbox/sandbox-model';
import { OutputLog, parseWorkerEvent } from '../../core/sandbox/sandbox-output';
import { DEFAULT_TIME_LIMIT, parseTimeLimit, TIME_LIMITS } from '../../core/sandbox/time-limit';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { CSHARP_DOWNLOAD_BYTES, CSHARP_STORED_BYTES } from './csharp-assets';
import { EXAMPLES } from './csharp-examples';
import { CSharpJob, CSharpResult, RunResult } from './csharp-job';
import { ERR, LIMITS } from './csharp-model';
import { failureKind, StatsError, statsError } from './csharp-protocol';
import { CSHARP_RUNNER } from './csharp-runner';
import { ResultArea, resultView } from '../../shared/result-view';

type Phase = 'idle' | 'loading' | 'compiling' | 'running';
type Outcome =
  | { kind: 'none' }
  | { kind: 'done'; ms: number; exitCode?: number }
  | { kind: 'not_compiled' }
  | { kind: 'error'; ms: number }
  | { kind: 'memory' }
  | { kind: 'stopped' }
  | { kind: 'timeout'; seconds: number }
  | { kind: 'failed'; message: string };

interface Attached { name: string; file: File }
interface Download { name: string; url: string; size: number }

const OUTPUT_NAME = 'csharp-output.txt';

/** Thrown when the page's own time limit ends a run (the worker is terminated). */
class HardTimeout extends Error {}

/** An added file the browser can no longer read (moved, deleted or changed since it was added). Not a failure of the engine. */
class UnreadableFile extends Error {
  constructor(readonly fileName: string) {
    super('unreadable_file');
  }
}

/**
 * C# sandbox: compile a snippet with Roslyn and run it with .NET, both as WebAssembly in Web Workers on this device
 * (csharp-runner.ts). Every run gets a fresh worker without network or storage. Every answer of a worker is checked
 * (csharp-protocol.ts); the page shows only its own texts for failures. Nothing is stored.
 */
@Component({
  selector: 'app-csharp-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CodeEditor, ResultArea],
  templateUrl: './csharp-page.html',
  styleUrl: './csharp-page.scss',
})
export class CSharpPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(CSHARP_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ticker: ReturnType<typeof setInterval> | undefined;
  private frame: number | undefined;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private stick = true;

  protected readonly limits = LIMITS;
  protected readonly bytes = formatBytes;
  protected readonly examples = EXAMPLES;
  protected readonly timeLimits = TIME_LIMITS;
  protected readonly downloadSize = formatBytes(CSHARP_DOWNLOAD_BYTES);
  protected readonly storedSize = formatBytes(CSHARP_STORED_BYTES);
  protected readonly supported = this.runner.supported;
  /** The licence texts sit next to the engine, whose folder is known once it has loaded. */
  protected readonly noticeUrl = signal<string | null>(null);

  protected readonly code = signal(EXAMPLES[0].code);
  protected readonly stdin = signal('');
  protected readonly limit = signal<string>(DEFAULT_TIME_LIMIT);
  protected readonly exampleId = signal<string>('');
  protected readonly phase = signal<Phase>('idle');
  /** True while a compiler is ready to use: after the first load, until something ends it. */
  protected readonly loaded = signal(false);
  protected readonly progress = signal(0);
  /** Whole seconds the code has been running, shown next to the status (not announced). */
  protected readonly elapsed = signal(0);
  protected readonly outcome = signal<Outcome>({ kind: 'none' });
  protected readonly error = signal<string | null>(null);
  /** Why files were not added; next to Add files. */
  protected readonly filesNote = signal('');
  /** That copying failed; next to Copy output. */
  protected readonly copyNote = signal('');
  protected readonly value = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly truncated = signal(false);
  protected readonly attached = signal<Attached[]>([]);
  protected readonly downloads = signal<Download[]>([]);
  protected readonly skipped = signal(0);
  protected readonly copied = signal(false);
  protected readonly more = signal(false);

  /** What the shown result belongs to. */
  private readonly ranWith = signal<{ code: string; stdin: string; files: Attached[] } | null>(null);
  /** The code, the input or the files changed since, so the result is an old one. */
  protected readonly stale = computed(() => {
    const r = this.ranWith();
    return this.phase() === 'idle' && r !== null && (r.code !== this.code() || r.stdin !== this.stdin() || r.files !== this.attached());
  });

  private readonly log = new OutputLog();
  private readonly version = signal(0);
  protected readonly segments = computed(() => (this.version(), [...this.log.list]));
  protected readonly hasOutput = computed(() => (this.version(), this.log.length > 0));
  protected readonly hasAnyOutput = computed(() => this.hasOutput() || this.failure() !== null || this.value() !== null);
  /** Why the output was cut, or nothing. The worker reports its own limit; the log also cuts, and does so for a stopped run too. */
  protected readonly cutNote = computed(() => {
    this.version();
    if (this.log.tooManySegments) return this.i18n.t('The output was cut: it switched between normal and error output too many times.');
    return this.truncated() || this.log.truncated ? this.i18n.t('The output was cut at 1,000,000 characters.') : '';
  });

  protected readonly sourceBytes = computed(() => utf8Length(this.code()));
  protected readonly tooBig = computed(() => this.sourceBytes() > LIMITS.maxSourceBytes);
  protected readonly stdinTooBig = computed(() => this.stdin().length > LIMITS.maxStdinChars);
  protected readonly canRun = computed(() => this.supported && this.phase() === 'idle' && this.code().trim() !== '' && !this.tooBig() && !this.stdinTooBig());

  /** What the status line says. It stays in the page (a live region), so a screen reader announces each change. */
  protected readonly status = computed(() => {
    const p = this.phase();
    if (p === 'loading' && this.progress() >= 1) return this.i18n.t('Starting C#…');
    if (p === 'loading') return this.i18n.t('Loading C#… {n}%', { n: Math.round(this.progress() * 100) });
    if (p === 'compiling') return this.i18n.t('Compiling…');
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

  /** The engine did not load or stopped: a text worth noticing. */
  protected readonly failedNote = computed(() => this.phase() === 'idle' && this.outcome().kind === 'failed');

  private outcomeText(o: Outcome): string {
    switch (o.kind) {
      case 'none': return this.supported ? this.i18n.t('Ready.') : '';
      case 'done': return o.exitCode ? this.i18n.t('Finished with exit code {code} in {time}.', { code: o.exitCode, time: this.seconds(o.ms) }) : this.i18n.t('Finished in {time}.', { time: this.seconds(o.ms) });
      case 'not_compiled': return this.i18n.t('The code did not compile.');
      case 'error': return this.i18n.t('Finished with an error in {time}.', { time: this.seconds(o.ms) });
      case 'memory': return this.i18n.t('The code used more memory than the sandbox allows (512 MB).');
      case 'stopped': return this.i18n.t('Stopped.');
      case 'timeout': return this.i18n.t('Stopped: the time limit of {n} s was reached.', { n: o.seconds });
      case 'failed': return o.message;
    }
  }

  private seconds(ms: number): string {
    return formatSeconds(ms, (n) => this.i18n.t('{n} s', { n }));
  }

  private readonly runButton = viewChild<ElementRef<HTMLButtonElement>>('runButton');
  private readonly stopButton = viewChild<ElementRef<HTMLButtonElement>>('stopButton');
  private readonly outBox = viewChild<ElementRef<HTMLElement>>('outBox');
  private readonly addFiles = viewChild<ElementRef<HTMLInputElement>>('addFiles');

  constructor() {
    if (!this.supported) this.error.set(this.i18n.t(ERR.not_supported));
    inject(DestroyRef).onDestroy(() => {
      this.stopTimer();
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      clearTimeout(this.copiedTimer);
      this.abort?.abort();
      this.runner.dispose();
      this.dropDownloads();
    });
    const held = inject(Handoff).take('csharp');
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
    if (this.phase() !== 'idle') return;
    const have = this.attached().map((a) => ({ name: a.name, size: a.file.size }));
    const { accepted, rejected, reason } = acceptDataFiles(have, list.map((f) => ({ name: f.name, size: f.size })));
    const taken = new Set(this.attached().map((a) => a.name));
    const add: Attached[] = [];
    const left = [...accepted];
    for (const f of list) {
      const i = left.findIndex((a) => a.name === f.name && a.size === f.size);
      if (i < 0) continue;
      left.splice(i, 1);
      const name = dataFileName(f.name, taken);
      taken.add(name);
      add.push({ name, file: f });
    }
    this.attached.update((a) => [...a, ...add]);
    if (add.length > 0) this.more.set(true);
    if (rejected > 0) {
      this.filesNote.set(
        reason === 'too_many' ? this.i18n.t('At most {n} files can be added.', { n: LIMITS.maxInputFiles })
        : reason === 'too_big' ? this.i18n.t('A file is larger than {size}, which is the most for one file.', { size: formatBytes(LIMITS.maxInputFileBytes) })
        : this.i18n.t('The files together are larger than {size}.', { size: formatBytes(LIMITS.maxInputTotalBytes) }),
      );
    } else this.filesNote.set('');
  }

  protected removeFile(a: Attached, ev: Event) {
    if (this.phase() !== 'idle') return;
    // The button goes away with its row: first move the focus to the next Remove button, or the previous one, or Add files.
    const buttons = Array.from((ev.currentTarget as HTMLElement).closest('ul')?.querySelectorAll('button') ?? []);
    const i = buttons.indexOf(ev.currentTarget as HTMLButtonElement);
    (buttons[i + 1] ?? buttons[i - 1] ?? this.addFiles()?.nativeElement)?.focus();
    this.attached.update((list) => list.filter((x) => x !== a));
  }

  // ---- running

  /** `clicked`: Run was pressed, not the shortcut in the editor. */
  protected async run(clicked = false) {
    if (!this.canRun()) return;
    const source = this.code();
    const fromButton = this.doc.activeElement === this.runButton()?.nativeElement;
    if (clicked) this.view.start();
    this.resetResult();
    this.ranWith.set({ code: source, stdin: this.stdin(), files: this.attached() });
    this.progress.set(0);
    this.elapsed.set(0);
    this.phase.set(this.loaded() ? 'compiling' : 'loading');
    const abort = (this.abort = new AbortController());
    const limitMs = parseTimeLimit(this.limit());
    if (fromButton) setTimeout(() => this.stopButton()?.nativeElement.focus());
    const sizeBytes = utf8Length(source);
    /** Compiling and running each get the full limit, counted from when the worker begins. */
    const startTimer = () => {
      this.stopTimer();
      if (limitMs > 0) this.timer = setTimeout(() => abort.abort(new HardTimeout()), limitMs);
    };
    let started = 0;
    const onEvent = (data: unknown) => {
      const ev = parseWorkerEvent(data);
      if (!ev) return;
      if (ev.type === 'output') {
        this.log.append(ev.stream, ev.text);
        this.schedule();
      } else if (ev.phase === 'running' && this.phase() === 'compiling') {
        this.phase.set('running');
        started = performance.now();
        startTimer();
        this.ticker = setInterval(() => this.elapsed.update((n) => n + 1), 1000);
      }
    };
    const work = <Op extends CSharpJob['op']>(job: Extract<CSharpJob, { op: Op }>): Promise<CSharpResult> =>
      this.runner.run(job, { signal: abort.signal, onEvent, onProgress: (f) => this.progress.set(f) });

    try {
      // Load the engine first, without a time limit (Stop still works), so the limit counts only the code.
      if (!this.loaded()) {
        await work<'init'>({ op: 'init' });
        this.loaded.set(true);
        this.noticeUrl.set(this.runner.noticeUrl);
      }
      const files = await Promise.all(this.attached().map(async (a) => ({
        name: a.name,
        data: await a.file.arrayBuffer().catch(() => { throw new UnreadableFile(a.name); }),
      })));
      if (abort.signal.aborted) throw new ToolAbortedError();
      this.phase.set('compiling');
      startTimer();
      const compiled = await work<'compile'>({ op: 'compile', source });
      this.stopTimer();
      if (compiled.op === 'errors') {
        this.failure.set(compiled.text);
        this.outcome.set({ kind: 'not_compiled' });
        this.record(sizeBytes, 'compile_error');
      } else if (compiled.op === 'compiled') {
        const out = await work<'run'>({ op: 'run', program: compiled.program, stdin: this.stdin(), files });
        if (out.op === 'done') this.finish(out.result, performance.now() - started, sizeBytes);
      }
    } catch (e) {
      this.stopTimer();
      if (e instanceof ToolAbortedError) {
        // Stopping a run leaves the compiler alone; stopping anything before that ended it.
        if (this.phase() !== 'running') this.loaded.set(false);
        const timedOut = abort.signal.reason instanceof HardTimeout;
        this.outcome.set(timedOut ? { kind: 'timeout', seconds: limitMs / 1000 } : { kind: 'stopped' });
        // A stop is the visitor's own choice; only the time limit is counted.
        if (timedOut) this.record(sizeBytes, 'timeout');
      } else if (e instanceof UnreadableFile) {
        // Nothing ran, and the engine is fine; nothing is counted.
        const message = `${e.fileName}: ${this.i18n.t('This file could not be read.')}`;
        this.outcome.set({ kind: 'failed', message });
      } else {
        const kind = failureKind(e instanceof ToolError ? e.kind : undefined);
        this.runner.dispose();
        this.loaded.set(false);
        const message = this.i18n.t(ERR[kind]);
        this.outcome.set({ kind: 'failed', message });
        this.record(sizeBytes, statsError(kind));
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
        if (this.failedNote()) this.view.error();
        else this.view.scroll();
      }
    }
  }

  protected onRunClick() {
    void this.run(true);
  }

  protected stop() {
    this.abort?.abort();
  }

  private resetResult() {
    this.error.set(null);
    this.filesNote.set('');
    this.copyNote.set('');
    this.value.set(null);
    this.failure.set(null);
    this.truncated.set(false);
    this.skipped.set(0);
    this.dropDownloads();
    this.log.clear();
    this.bump();
    this.stick = true;
    this.outcome.set({ kind: 'none' });
  }

  private finish(r: RunResult, ms: number, sizeBytes: number) {
    this.truncated.set(r.truncated);
    if (r.truncated) this.log.markTruncated();
    this.value.set(r.value ?? null);
    this.skipped.set(r.skippedFiles);
    if (r.files.length > 0) this.downloads.set(r.files.map((f) => this.toDownload(f)));
    if (r.status === 'ok') {
      this.outcome.set({ kind: 'done', ms, exitCode: r.exitCode });
      this.record(sizeBytes);
    } else {
      this.failure.set(r.error ?? null);
      this.outcome.set(r.status === 'memory' ? { kind: 'memory' } : { kind: 'error', ms });
      // The kind only: the error text is the visitor's content.
      this.record(sizeBytes, r.status === 'memory' ? 'memory_limit' : 'csharp_error');
    }
  }

  private record(sizeBytes: number, kind?: StatsError) {
    void this.stats.record({ tool: 'csharp', converter: 'csharp', inputExt: 'cs', sizeBytes, ...(kind ? { error: Object.assign(new Error(kind), { kind }) } : {}) });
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
    this.ranWith.set(null);
    this.copyNote.set('');
    this.outcome.set({ kind: 'none' });
    this.truncated.set(false);
    this.value.set(null);
    this.failure.set(null);
    this.skipped.set(0);
    this.dropDownloads();
    this.bump();
  }

  /** The text that is copied or saved, in the order of the page: the output, the error, then the value of the last line. */
  private outputText(): string {
    let text = this.log.text;
    for (const part of [this.failure(), this.value()]) {
      if (part === null || part === '') continue;
      text += (text && !text.endsWith('\n') ? '\n' : '') + part + '\n';
    }
    return text;
  }

  protected async copy() {
    if (!this.hasAnyOutput()) return;
    try {
      await copyText(this.outputText());
      this.copyNote.set('');
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
    } catch {
      this.copyNote.set(this.i18n.t('Could not copy. Select the text and copy it yourself.'));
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
