import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { OfflineService } from '../../core/offline/offline.service';
import { SpeechModelService } from '../../core/speech/speech-model.service';
import { SPEECH_MODELS, SpeechModelId, failureText, modelById } from '../../core/speech/speech-models';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { estimateRemaining, formatSpan, speedFactor } from './stt-audio';
import { engineSupport, sttErrorText } from './stt-errors';
import { Segment, toPlainText, toSegments, toSrt, toVtt, transcriptName } from './stt-format';
import { AUTO_LANGUAGE, SPOKEN_LANGUAGES, languageForJob, languageName } from './stt-languages';
import { SttEvent, SttTask } from './stt-protocol';
import { SttToolService } from './stt-tool.service';

type Phase = 'idle' | 'reading' | 'loading' | 'running';
interface Done { segments: Segment[]; text: string; srt: string; vtt: string; base: string }
interface Download { url: string; name: string }

@Component({
  selector: 'app-transcribe-panel',
  imports: [FormsModule],
  providers: [SttToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transcribe-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './transcribe-panel.scss'],
})
export class TranscribePanel {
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
  protected readonly chunk = signal({ done: 0, total: 0, elapsedMs: 0 });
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
  protected readonly speed = computed(() => {
    const c = this.chunk();
    if (c.done < 1) return null;
    // Each window after the first adds 20 s of new sound (30 s windows overlap by 5 s on each side).
    const sound = c.done === 1 ? 30 : 30 + (c.done - 1) * 20;
    const left = estimateRemaining(c.done, c.total, c.elapsedMs);
    return { factor: Math.round(speedFactor(sound, c.elapsedMs) * 10) / 10, left: left === null ? '' : formatSpan(left) };
  });
  private abort?: AbortController;

  constructor() {
    void this.models.refresh();
    effect(() => this.busyChange.emit(this.busy()));
    // A different file or a different part makes the old result stale.
    effect(() => { this.file(); this.start(); this.end(); untracked(() => { if (!this.busy()) this.clearResult(); }); });
    inject(DestroyRef).onDestroy(() => { this.abort?.abort(); this.tool.release(); this.revoke(); });
  }

  private focus(id: string) { setTimeout(() => this.doc.getElementById(id)?.focus()); }

  // A different choice makes the old transcript stale, so it goes away.
  protected pick(id: SpeechModelId) { if (!this.busy()) { this.modelId.set(id); this.clearResult(); } }
  protected setLanguage(v: string) { if (!this.busy()) { this.language.set(v); this.clearResult(); } }
  protected setTask(t: SttTask) { if (!this.busy()) { this.task.set(t); this.clearResult(); } }

  protected async download(force = false) {
    await this.models.download(this.modelId(), force);
    this.focus(this.ready() ? 'tp-start' : 'tp-model-status');
  }
  protected cancelDownload() { this.models.cancel(this.modelId()); this.focus('tp-download'); }
  protected async removeModel() {
    await this.models.remove(this.modelId());
    this.focus('tp-download');
  }

  protected cancel() { this.abort?.abort(); }

  protected async run() {
    if (this.busy() || !this.ready() || this.blocked()) return;
    const ctrl = (this.abort = new AbortController());
    this.error.set(null);
    this.clearResult();
    this.partial.set('');
    this.detected.set(null);
    this.fraction.set(0);
    this.chunk.set({ done: 0, total: 0, elapsedMs: 0 });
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
      const segments = toSegments(r.chunks, start ?? 0);
      const text = segments.length ? toPlainText(segments) : r.text.trim();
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
      this.focus(this.result() ? 'tp-result' : this.error() ? 'tp-error' : 'tp-start');
    }
  }

  private onEvent(e: SttEvent) {
    if (e.type === 'stage') this.chunk.update((c) => ({ ...c, total: e.total }));
    else if (e.type === 'language') this.detected.set(languageName(e.code));
    else if (e.type === 'partial') this.partial.set(e.text);
    else if (e.type === 'chunk') this.chunk.set({ done: e.done, total: e.total, elapsedMs: e.elapsedMs });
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
