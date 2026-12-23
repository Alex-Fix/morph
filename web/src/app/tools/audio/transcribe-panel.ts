import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { OfflineService } from '../../core/offline/offline.service';
import { SpeechModelService } from '../../core/speech/speech-model.service';
import { SPEECH_MODELS, SpeechModelId, failureText, modelById } from '../../core/speech/speech-models';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { formatSpan } from './stt-audio';
import { processingSpeed, secondsLeft } from './stt-progress';
import { collapseRepeats } from './stt-format';
import { dropInSilence } from './stt-silence';
import { engineSupport, sttErrorText } from './stt-errors';
import { Segment, stripSpecialTokens, toPlainText, toSegments, toSrt, toVtt, transcriptName } from './stt-format';
import { AUTO_LANGUAGE, SPOKEN_LANGUAGES, languageForJob, languageName } from './stt-languages';
import { SttEvent, SttTask } from './stt-protocol';
import { SttToolService } from './stt-tool.service';
import { ResultArea, resultView } from '../../shared/result-view';

type Phase = 'idle' | 'reading' | 'loading' | 'running';
interface Done { segments: Segment[]; text: string; srt: string; vtt: string; base: string }
interface Download { url: string; name: string }

@Component({
  selector: 'app-transcribe-panel',
  imports: [FormsModule, ResultArea],
  providers: [SttToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transcribe-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './transcribe-panel.scss'],
})
export class TranscribePanel {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  private readonly tool = inject(SttToolService);
  private readonly doc = inject(DOCUMENT);
  protected readonly models = inject(SpeechModelService);
  protected readonly offline = inject(OfflineService);
  protected readonly i18n = inject(I18n);

  readonly file = input.required<File>();
  /** The part to transcribe, in seconds; null means from the start or to the end. */
  readonly start = input<number | null>(null);
  readonly end = input<number | null>(null);
  /** The page found a problem with the times, so nothing can start. */
  readonly blocked = input(false);
  /** Tells the page when work starts and stops, so it can lock the file and the selection. */
  readonly busyChange = output<boolean>();

  protected readonly choices = SPEECH_MODELS;
  protected readonly languages = SPOKEN_LANGUAGES;
  protected readonly auto = AUTO_LANGUAGE;
  protected readonly size = formatBytes;
  protected readonly supported = engineSupport(globalThis as never);
  protected readonly modelId = signal<SpeechModelId>('tiny');
  protected readonly language = signal<string>(AUTO_LANGUAGE);
  protected readonly task = signal<SttTask>('transcribe');
  protected readonly phase = signal<Phase>('idle');
  protected readonly fraction = signal(0);
  protected readonly chunk = signal({ window: 1, total: 0, fraction: 0, elapsedMs: 0, seconds: 0 });
  protected readonly partial = signal('');
  protected readonly detected = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<Done | null>(null);
  protected readonly downloads = signal<Record<'txt' | 'srt' | 'vtt', Download> | null>(null);
  protected readonly copied = signal(false);
  protected readonly busy = computed(() => this.phase() !== 'idle');

  protected readonly model = computed(() => modelById(this.modelId())!);
  protected readonly state = computed(() => this.models.state(this.modelId()));
  protected readonly ready = computed(() => this.state().status === 'ready');
  protected readonly downloading = computed(() => this.state().status === 'downloading');
  protected readonly pct = computed(() => Math.round(this.models.progress(this.modelId()) * 100));
  protected readonly saver = computed(() => this.models.saverPending() === this.modelId());
  protected readonly failure = computed(() => { const f = this.state().failure; return f ? failureText(f) : null; });
  protected readonly runPct = computed(() => Math.round(this.fraction() * 100));
  protected readonly running = computed(() => this.phase() === 'running');
  protected readonly stage = computed(() => ({ idle: '', reading: 'Reading the sound…', loading: 'Loading the speech model…', running: 'Transcribing…' })[this.phase()]);
  /** Speed and time left, only once there is enough to go on. `finishing` replaces "0 seconds left", which would be a lie until the result is there. */
  protected readonly speed = computed(() => {
    const c = this.chunk();
    if (c.fraction <= 0 || c.seconds <= 0) return null;
    const left = secondsLeft(c.fraction, c.elapsedMs);
    return { factor: processingSpeed(c.fraction, c.seconds, c.elapsedMs), left: left === null || left === 0 ? '' : formatSpan(left), finishing: left === 0 };
  });
  private abort?: AbortController;

  constructor() {
    void this.models.refresh();
    effect(() => this.busyChange.emit(this.busy()));
    // A different file or a different part makes the old result stale.
    effect(() => { this.file(); this.start(); this.end(); untracked(() => { if (!this.busy()) this.clearResult(); }); });
    inject(DestroyRef).onDestroy(() => { this.abort?.abort(); this.tool.release(); this.revoke(); });
  }

  /** Cancel is gone with the progress. A person who went on to something else keeps the focus there. */
  private focusIfLost(id: string) {
    setTimeout(() => {
      const active = this.doc.activeElement;
      const target = this.doc.getElementById(id);
      if (!active || active.contains(target)) target?.focus({ preventScroll: true });
    });
  }
  private focus(id: string) { setTimeout(() => this.doc.getElementById(id)?.focus()); }

  // A different choice makes the old transcript stale, so it goes away.
  protected pick(id: SpeechModelId) { if (!this.busy()) { this.modelId.set(id); this.clearResult(); } }
  protected setLanguage(v: string) { if (!this.busy()) { this.language.set(v); this.clearResult(); } }
  protected setTask(t: SttTask) { if (!this.busy()) { this.task.set(t); this.clearResult(); } }

  protected async download(force = false) {
    await this.models.download(this.modelId(), force);
    // The button for the next step: Start when the model is ready; otherwise Download or Try again, which is where a cancel or a failure leaves things.
    this.focus(this.ready() ? 'tp-start' : 'tp-download');
  }
  protected cancelDownload() { this.models.cancel(this.modelId()); }
  protected async removeModel() {
    await this.models.remove(this.modelId());
    this.focus('tp-download');
  }

  protected cancel() { this.abort?.abort(); }

  protected async run() {
    if (this.busy() || !this.ready() || this.blocked()) return;
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    this.error.set(null);
    this.clearResult();
    this.partial.set('');
    this.detected.set(null);
    this.fraction.set(0);
    this.chunk.set({ window: 1, total: 0, fraction: 0, elapsedMs: 0, seconds: 0 });
    this.phase.set('reading');
    this.focus('tp-progress');
    const start = this.start();
    const end = this.end();
    const file = this.file();
    try {
      const r = await this.tool.transcribe(
        { file, model: this.model(), language: languageForJob(this.language()), task: this.task(), start, end },
        {
          signal: ctrl.signal,
          onStage: (s) => this.phase.set(s),
          onProgress: (f) => this.fraction.set(f),
          onEvent: (e) => this.onEvent(e),
        },
      );
      // Text over silence and endless loops are the model making things up; both are removed before anything is shown or saved.
      const segments = collapseRepeats(dropInSilence(toSegments(r.chunks, start ?? 0, (start ?? 0) + r.seconds), r.silent, start ?? 0));
      const text = segments.length ? toPlainText(segments) : r.chunks.length || r.silent.every(Boolean) ? '' : stripSpecialTokens(r.text).trim();
      if (!text) { this.error.set('No speech was found in this part. Check the language, or choose a part with speech.'); }
      else {
        const srt = toSrt(segments);
        const vtt = toVtt(segments);
        this.result.set({ segments, text, srt, vtt, base: file.name });
        this.makeDownloads(file.name, text, srt, vtt);
      }
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) this.error.set(sttErrorText(e));
    } finally {
      this.phase.set('idle');
      this.partial.set('');
      this.abort = undefined;
      if (this.result()) this.view.show();
      else {
        if (this.error()) this.view.error();
        else this.view.cancel();
        this.focusIfLost(this.error() ? 'tp-error' : 'tp-start');
      }
    }
  }

  private onEvent(e: SttEvent) {
    if (e.type === 'stage') this.chunk.update((c) => ({ ...c, total: e.total, seconds: e.seconds }));
    else if (e.type === 'language') this.detected.set(languageName(e.code));
    else if (e.type === 'partial') this.partial.set(e.text);
    else if (e.type === 'chunk') this.chunk.update((c) => ({ ...c, window: e.window, total: e.total, fraction: e.fraction, elapsedMs: e.elapsedMs }));
  }

  private makeDownloads(name: string, text: string, srt: string, vtt: string) {
    this.revoke();
    const mk = (body: string, type: string, ext: 'txt' | 'srt' | 'vtt'): Download => ({ url: URL.createObjectURL(new Blob([body], { type: `${type};charset=utf-8` })), name: transcriptName(name, ext) });
    this.downloads.set({ txt: mk(text, 'text/plain', 'txt'), srt: mk(srt, 'application/x-subrip', 'srt'), vtt: mk(vtt, 'text/vtt', 'vtt') });
  }

  private revoke() {
    const d = this.downloads();
    if (d) for (const x of Object.values(d)) URL.revokeObjectURL(x.url);
    this.downloads.set(null);
  }

  private clearResult() {
    this.revoke();
    this.result.set(null);
    this.copied.set(false);
    this.error.set(null);
  }

  protected async copy() {
    const r = this.result();
    if (!r) return;
    try { await navigator.clipboard.writeText(r.text); this.copied.set(true); }
    catch { this.copied.set(false); this.error.set('Could not copy. Select the text and copy it yourself.'); }
  }
}
