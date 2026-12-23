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
import { JAVASCRIPT_RUNNER } from './javascript-runner';
import { QUICKJS_BASE, QUICKJS_BYTES } from './js-assets';
import { EXAMPLES } from './js-examples';
import { JsJob } from './js-job';
import { LIMITS } from './js-model';
import { failureKind, failureMessage, isReady, needsFreshWorker, PageResult, parseRunResult, StatsError, statsError } from './js-protocol';
import { ResultArea, resultView } from '../../shared/result-view';

type Phase = 'idle' | 'loading' | 'running';
type Outcome =
  | { kind: 'none' }
  | { kind: 'done'; ms: number }
  | { kind: 'error'; ms: number }
  | { kind: 'stopped' }
  | { kind: 'timeout'; seconds: number }
  | { kind: 'failed'; message: string };

interface Attached { name: string; file: File }
interface Download { name: string; url: string; size: number }

const OUTPUT_NAME = 'javascript-output.txt';

/** Thrown when the page's own time limit ends a run (the worker is terminated). */
class HardTimeout extends Error {}

/** An added file the browser can no longer read (moved, deleted or changed since it was added). Not a failure of the engine. */
class UnreadableFile extends Error {
  constructor(readonly fileName: string) {
    super('unreadable_file');
  }
}

/**
 * JavaScript sandbox: run a snippet in QuickJS-ng (compiled to WebAssembly) in a Web Worker on this device. The code
 * runs in its own realm with no DOM, no network and no access to the worker. Every message from the worker is checked
 * (js-protocol.ts); the page shows only its own texts for failures. Nothing is stored.
 */
@Component({
  selector: 'app-javascript-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CodeEditor, ResultArea],
  templateUrl: './javascript-page.html',
  styleUrl: './javascript-page.scss',
})
export class JavascriptPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly runner = inject(JAVASCRIPT_RUNNER);
  private readonly doc = inject(DOCUMENT);
  private abort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame: number | undefined;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;
  private stick = true;

  protected readonly limits = LIMITS;
  protected readonly bytes = formatBytes;
  protected readonly examples = EXAMPLES;
  protected readonly timeLimits = TIME_LIMITS;
  protected readonly engineSize = formatBytes(QUICKJS_BYTES);
  protected readonly noticeUrl = `${QUICKJS_BASE}NOTICE.txt`;

  protected readonly code = signal(EXAMPLES[0].code);
  protected readonly stdin = signal('');
  protected readonly limit = signal<string>(DEFAULT_TIME_LIMIT);
  protected readonly exampleId = signal<string>('');
  protected readonly phase = signal<Phase>('idle');
  /** True once the engine has loaded in the current worker; false again after Stop, the time limit or a crash. */
  protected readonly loaded = signal(false);
  protected readonly outcome = signal<Outcome>({ kind: 'none' });
  protected readonly error = signal<string | null>(null);
  protected readonly note = signal<string | null>(null);
  protected readonly value = signal<string | null>(null);
  protected readonly failure = signal<string | null>(null);
  protected readonly ranAsModule = signal(false);
  protected readonly unfinished = signal(false);
  protected readonly importFailed = signal(false);
  protected readonly memory = signal(false);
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
  protected readonly canRun = computed(() => this.phase() === 'idle' && this.code().trim() !== '' && !this.tooBig() && !this.stdinTooBig());

  /** What the status line says. It stays in the page (a live region), so a screen reader announces each change. */
  protected readonly status = computed(() => {
    const p = this.phase();
    if (p === 'loading') return this.i18n.t('Loading the JavaScript engine…');
    if (p === 'running') return this.i18n.t('Running…');
    const o = this.outcome();
    switch (o.kind) {
      case 'none': return this.i18n.t('Ready.');
      case 'done': return this.i18n.t('Finished in {time}.', { time: this.seconds(o.ms) });
      case 'error': return this.i18n.t('Finished with an error in {time}.', { time: this.seconds(o.ms) });
      case 'stopped': return this.i18n.t('Stopped.');
      case 'timeout': return this.i18n.t('Stopped: the time limit of {n} s was reached.', { n: o.seconds });
      case 'failed': return o.message;
    }
  });

  private seconds(ms: number): string {
    return formatSeconds(ms, (n) => this.i18n.t('{n} s', { n }));
  }

  private readonly runButton = viewChild<ElementRef<HTMLButtonElement>>('runButton');
  private readonly stopButton = viewChild<ElementRef<HTMLButtonElement>>('stopButton');
  private readonly outBox = viewChild<ElementRef<HTMLElement>>('outBox');
  private readonly addFiles = viewChild<ElementRef<HTMLInputElement>>('addFiles');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.stopTimer();
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      clearTimeout(this.copiedTimer);
      this.abort?.abort();
      this.runner.dispose();
      this.dropDownloads();
    });
    const held = inject(Handoff).take('javascript');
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
    this.error.set(null);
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
      this.note.set(
        reason === 'too_many' ? this.i18n.t('At most {n} files can be added.', { n: LIMITS.maxInputFiles })
        : reason === 'too_big' ? this.i18n.t('A file is larger than {size}, which is the most for one file.', { size: formatBytes(LIMITS.maxInputFileBytes) })
        : this.i18n.t('The files together are larger than {size}.', { size: formatBytes(LIMITS.maxInputTotalBytes) }),
      );
    } else this.note.set(null);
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
    this.phase.set(this.loaded() ? 'running' : 'loading');
    const abort = (this.abort = new AbortController());
    const limitMs = parseTimeLimit(this.limit());
    if (fromButton) setTimeout(() => this.stopButton()?.nativeElement.focus());
    const sizeBytes = utf8Length(source);
    const onEvent = (data: unknown) => {
      const ev = parseWorkerEvent(data);
      if (!ev) return;
      if (ev.type === 'output') {
        this.log.append(ev.stream, ev.text);
        this.schedule();
      } else if (ev.phase === 'running' && this.phase() === 'loading') this.phase.set('running');
    };

    try {
      // Load the engine first, without a time limit (Stop still works), so the limit counts only the code.
      if (!this.loaded()) {
        const ready = await this.runner.run({ op: 'init' }, { signal: abort.signal, onEvent });
        if (!isReady(ready)) throw new ToolError('', 'unexpected');
        this.loaded.set(true);
      }
      const files = await Promise.all(this.attached().map(async (a) => ({
        name: a.name,
        data: await a.file.arrayBuffer().catch(() => { throw new UnreadableFile(a.name); }),
      })));
      if (abort.signal.aborted) throw new ToolAbortedError();
      this.phase.set('running');
      const job: JsJob = { op: 'run', source, stdin: this.stdin(), files, limitMs };
      // The page's own limit starts now, when the job is posted: the worker stops itself at the limit, and this
      // terminates it a little later if it did not (long native work, or code that keeps the engine from answering).
      if (limitMs > 0) this.timer = setTimeout(() => abort.abort(new HardTimeout()), limitMs + LIMITS.hardStopGraceMs);
      const out = await this.runner.run(job, { signal: abort.signal, onEvent });
      const result = parseRunResult(out);
      if (!result) throw new ToolError('', 'unexpected');
      this.finish(result, sizeBytes, limitMs);
    } catch (e) {
      this.stopTimer();
      if (e instanceof ToolAbortedError) {
        this.loaded.set(false);
        const timedOut = abort.signal.reason instanceof HardTimeout;
        this.outcome.set(timedOut ? { kind: 'timeout', seconds: limitMs / 1000 } : { kind: 'stopped' });
        // A stop is the visitor's own choice; only the time limit is counted.
        if (timedOut) this.record(sizeBytes, 'timeout');
      } else if (e instanceof UnreadableFile) {
        // Nothing ran, and the engine is fine: the next run uses the same worker, and nothing is counted.
        const message = `${e.fileName}: ${this.i18n.t('This file could not be read.')}`;
        this.outcome.set({ kind: 'failed', message });
        this.error.set(message);
      } else {
        const kind = failureKind(e instanceof ToolError ? e.kind : undefined);
        if (needsFreshWorker(kind)) {
          this.runner.dispose();
          this.loaded.set(false);
        }
        const message = this.i18n.t(failureMessage(kind));
        this.outcome.set({ kind: 'failed', message });
        this.error.set(message);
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
        if (this.error()) this.view.error();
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
    this.note.set(null);
    this.value.set(null);
    this.failure.set(null);
    this.ranAsModule.set(false);
    this.unfinished.set(false);
    this.importFailed.set(false);
    this.memory.set(false);
    this.truncated.set(false);
    this.skipped.set(0);
    this.dropDownloads();
    this.log.clear();
    this.bump();
    this.stick = true;
    this.outcome.set({ kind: 'none' });
  }

  private finish(r: PageResult, sizeBytes: number, limitMs: number) {
    if (r.restart) {
      // The engine could not be cleaned up, or its memory grew large: the next run starts in a fresh worker.
      this.runner.dispose();
      this.loaded.set(false);
    }
    this.truncated.set(r.truncated);
    if (r.truncated) this.log.markTruncated();
    this.value.set(r.value ?? null);
    // After an import error the other hint says what matters.
    this.ranAsModule.set(r.module && !r.importFailed);
    this.unfinished.set(r.unfinished);
    this.skipped.set(r.skippedFiles);
    if (r.files.length > 0) this.downloads.set(r.files.map((f) => this.toDownload(f)));
    if (r.status === 'timeout') {
      this.outcome.set({ kind: 'timeout', seconds: limitMs / 1000 });
      this.record(sizeBytes, 'timeout');
    } else if (r.status === 'error') {
      // No error text when only promises were rejected: those errors are in the output.
      this.failure.set(r.error ?? null);
      this.importFailed.set(r.importFailed);
      this.memory.set(r.memory);
      this.outcome.set({ kind: 'error', ms: r.ms });
      // The kind only: the error text is the visitor's content.
      this.record(sizeBytes, r.memory ? 'memory_limit' : 'js_error');
    } else {
      this.outcome.set({ kind: 'done', ms: r.ms });
      this.record(sizeBytes);
    }
  }

  private record(sizeBytes: number, kind?: StatsError) {
    void this.stats.record({ tool: 'javascript', converter: 'javascript', inputExt: 'js', sizeBytes, ...(kind ? { error: Object.assign(new Error(kind), { kind }) } : {}) });
  }

  private stopTimer() {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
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
    this.truncated.set(false);
    this.value.set(null);
    this.failure.set(null);
    this.ranAsModule.set(false);
    this.unfinished.set(false);
    this.importFailed.set(false);
    this.memory.set(false);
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
      this.copied.set(true);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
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
