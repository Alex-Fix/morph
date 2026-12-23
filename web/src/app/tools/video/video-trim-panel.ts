import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, afterNextRender, Injector, WritableSignal, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { decodeForWaveform } from '../../shared/media/media-decode';
import { TimeError, checkTrim, parseTime } from '../../shared/media/media-time';
import { Peaks, formatClock, minGap, usesFineSteps } from '../../shared/media/waveform';
import { WaveformTrim } from '../../shared/media/waveform-trim';
import { formatBytes } from './video-format';
import { VideoToolService } from './video-tool.service';
import { canQuickCut, hereAsEnd, hereAsStart, isGif, trimInputExt, trimOutputExt, trimmedName } from './video-trim';
import { ResultArea, resultView } from '../../shared/result-view';

interface Output { url: string; name: string; ext: string; size: number; seconds: number | null; extra: number | null }

/** Shown instead of the sound when it cannot be drawn: the handles work the same on a flat line. */
const FLAT: Peaks = { min: new Float32Array(1), max: new Float32Array(1) };
/** Differences below this are rounding, not a cut that started early. */
const NOTABLE_SECONDS = 0.3;

/** The Trim tab: player, timeline, time fields and the cut itself. The page owns the file. */
@Component({
  selector: 'app-video-trim-panel',
  imports: [FormsModule, RouterLink, WaveformTrim, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-trim-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './video-trim-panel.scss'],
})
export class VideoTrimPanel {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  readonly file = input.required<File>();
  /** False while another tab is shown: the choices and the result stay, the player stops. */
  readonly active = input(true);
  readonly busyChange = output<boolean>();

  protected readonly tool = inject(VideoToolService);
  private readonly injector = inject(Injector);
  protected readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly player = viewChild<ElementRef<HTMLVideoElement>>('player');
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly trimButton = viewChild<ElementRef<HTMLButtonElement>>('trimButton');
  private abort?: AbortController;
  private loadId = 0;

  protected readonly flat = FLAT;
  protected readonly bytes = formatBytes;
  protected readonly clock = formatClock;
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly preview = signal<'loading' | 'ok' | 'none'>('loading');
  private readonly videoSeconds = signal<number | null>(null);
  private readonly soundSeconds = signal<number | null>(null);
  protected readonly peaks = signal<Peaks | null>(null);
  protected readonly playhead = signal<number | null>(null);
  protected readonly startText = signal('');
  protected readonly endText = signal('');
  protected readonly exact = signal(false);
  protected readonly busy = signal(false);
  protected readonly progress = signal(0);
  protected readonly error = signal<{ text: string; offerExact: boolean } | null>(null);
  protected readonly output = signal<Output | null>(null);
  /** False when this browser cannot show the picture of the result; it can still be saved. */
  protected readonly resultShows = signal(true);

  protected readonly gif = computed(() => isGif(this.file().name, this.file().type));
  protected readonly inputExt = computed(() => trimInputExt(this.file().name, this.file().type));
  /** AVI and other kinds the quick cut cannot write are always encoded again. */
  protected readonly alwaysExact = computed(() => !canQuickCut(this.inputExt()));
  protected readonly useExact = computed(() => this.exact() || this.alwaysExact());
  protected readonly duration = computed(() => this.videoSeconds() ?? this.soundSeconds());
  protected readonly fineSteps = computed(() => usesFineSteps(this.duration() ?? 0));
  protected readonly pct = computed(() => Math.round(this.progress() * 100));

  /** The typed times as numbers, or the text that says what is wrong with them. */
  private readonly times = computed<{ start: number | null; end: number | null; error: string | null }>(() => {
    try {
      const start = parseTime(this.startText());
      const end = parseTime(this.endText());
      checkTrim(start, end);
      const d = this.duration();
      return { start, end, error: d !== null && start !== null && start >= d ? 'The start is after the end of the file.' : null };
    } catch (e) {
      return { start: null, end: null, error: e instanceof TimeError && e.reason === 'range' ? e.message : 'Use seconds (90) or minutes:seconds (1:30).' };
    }
  });
  protected readonly timeError = computed(() => this.times().error);
  /** Something has to be cut off: the whole video is no part. */
  protected readonly hasPart = computed(() => {
    const { start, end } = this.times();
    const d = this.duration();
    return (start ?? 0) > 0 || (end !== null && (d === null || end < d));
  });
  private lastSelection: { start: number; end: number } | null = null;
  /** Where the handles are. They stay put while a field holds something unusable. */
  protected readonly selection = computed(() => {
    const d = this.duration();
    if (d === null) return null;
    const t = this.times();
    if (!t.error) {
      const start = Math.min(t.start ?? 0, d);
      const end = Math.min(t.end ?? d, d);
      if (end - start >= minGap(d) - 1e-6) return (this.lastSelection = { start, end });
    }
    return this.lastSelection ?? { start: 0, end: d };
  });
  protected readonly selectedText = computed(() => {
    const s = this.timeError() ? null : this.selection();
    return s ? this.i18n.t('Selected: {start} to {end} ({length})', { start: formatClock(s.start), end: formatClock(s.end), length: formatClock(s.end - s.start) }) : '';
  });
  protected readonly extraText = computed(() => {
    const o = this.output();
    if (!o) return null;
    if (o.extra === null) return this.i18n.t('The result may start before the time you chose. Anything before that time can be seen by anyone who gets the file.');
    if (o.extra < NOTABLE_SECONDS) return null;
    return this.i18n.t('The result is about {seconds} s longer than the part you chose. The extra part can be seen by anyone who gets the file.', { seconds: new Intl.NumberFormat(this.i18n.shown(), { maximumFractionDigits: 1 }).format(o.extra) });
  });

  constructor() {
    effect(() => {
      const f = this.file();
      untracked(() => this.open(f));
    });
    effect(() => { if (!this.active()) this.player()?.nativeElement.pause(); });
    effect(() => this.busyChange.emit(this.busy()));
    this.destroyRef.onDestroy(() => {
      this.abort?.abort();
      this.loadId++;
      this.closePreview();
      this.clearOutput();
    });
  }

  private open(f: File) {
    this.abort?.abort();
    this.closePreview();
    this.clearOutput();
    this.error.set(null);
    this.preview.set('loading');
    this.videoSeconds.set(null);
    this.soundSeconds.set(null);
    this.peaks.set(null);
    this.playhead.set(null);
    this.lastSelection = null;
    this.startText.set('');
    this.endText.set('');
    this.exact.set(false);
    const id = ++this.loadId;
    if (this.gif()) return;
    this.previewUrl.set(URL.createObjectURL(f));
    void this.drawSound(f, id);
  }

  private async drawSound(f: File, id: number) {
    const r = await decodeForWaveform(f);
    if (r.kind !== 'ok') return;
    void r.decoded.ctx.close();
    if (id !== this.loadId) return;
    this.soundSeconds.set(r.decoded.buffer.duration);
    this.peaks.set(r.decoded.peaks);
  }

  protected onMetadata(ev: Event) {
    const v = ev.target as HTMLVideoElement;
    if (Number.isFinite(v.duration) && v.duration > 0) this.videoSeconds.set(v.duration);
    // The browser knows the sound but not the picture (HEVC in some browsers): a black box helps nobody.
    if (v.videoWidth > 0) this.preview.set('ok');
    else this.noPreview();
  }

  protected onResultMetadata(ev: Event) {
    if ((ev.target as HTMLVideoElement).videoWidth === 0) this.resultShows.set(false);
  }

  protected noPreview() {
    this.preview.set('none');
    this.playhead.set(null);
    this.closePreview();
  }

  protected onTime(ev: Event) {
    this.playhead.set((ev.target as HTMLVideoElement).currentTime);
  }

  /** The player shows the frame at the handle that moved. */
  private seek(t: number) {
    const v = this.player()?.nativeElement;
    if (!v) return;
    v.pause();
    v.currentTime = t;
  }

  protected moveStart(t: number) {
    this.change(this.startText, t <= 0 ? '' : formatClock(t));
    this.seek(t);
  }

  protected moveEnd(t: number) {
    this.change(this.endText, t >= (this.duration() ?? Infinity) - 0.05 ? '' : formatClock(t));
    this.seek(t);
  }

  /** A typed time shows its frame too, as soon as it is a time. */
  protected typeTime(field: WritableSignal<string>, text: string) {
    this.change(field, text);
    try {
      const t = parseTime(text);
      if (t !== null) this.seek(Math.min(t, this.duration() ?? t));
    } catch { /* not a time yet */ }
  }

  protected startHere() {
    const v = this.player()?.nativeElement;
    if (v) this.change(this.startText, v.currentTime <= 0 ? '' : formatClock(hereAsStart(v.currentTime)));
  }

  protected endHere() {
    const v = this.player()?.nativeElement;
    if (v) this.change(this.endText, v.currentTime >= (this.duration() ?? Infinity) - 0.05 ? '' : formatClock(hereAsEnd(v.currentTime)));
  }

  protected onExact(ev: Event) {
    this.change(this.exact, (ev.target as HTMLInputElement).checked);
  }

  /** Any change makes an old result wrong, so it goes away. */
  protected change<T>(sig: { set(v: T): void }, v: T) {
    if (this.busy()) return;
    this.error.set(null);
    sig.set(v);
    this.clearOutput();
  }

  protected reset() {
    this.change(this.startText, '');
    this.change(this.endText, '');
  }

  protected cancel() {
    this.abort?.abort();
  }

  protected useExactCut() {
    this.change(this.exact, true);
    void this.trim();
  }

  protected async trim() {
    const f = this.file();
    if (this.busy() || this.timeError() || !this.hasPart()) return;
    const { start, end } = this.times();
    const exact = this.useExact();
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    this.player()?.nativeElement.pause();
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.clearOutput();
    this.focusNext(this.cancelButton);
    try {
      const r = await this.tool.trim(f, { start, end }, exact, { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) });
      if (ctrl.signal.aborted) return;
      const ext = trimOutputExt(this.inputExt(), exact);
      this.resultShows.set(true);
      this.output.set({ url: URL.createObjectURL(r.blob), name: trimmedName(f.name, ext), ext, size: r.blob.size, seconds: r.seconds, extra: r.extraSeconds === null && !start ? 0 : r.extraSeconds });
      this.view.show();
    } catch (e) {
      if (e instanceof ToolAbortedError) this.focusNext(this.trimButton);
      else {
        this.error.set({ text: e instanceof Error ? e.message : 'This video could not be trimmed.', offerExact: e instanceof ToolError && e.kind === 'quick_failed' });
        this.focusNext(this.trimButton);
        this.view.error();
      }
    } finally {
      if (this.abort === ctrl) this.busy.set(false);
    }
  }

  /** The button that was pressed is gone after the press, so the focus moves on to what replaced it. */
  private focusNext(target: () => ElementRef<HTMLElement> | undefined) {
    if (this.destroyRef.destroyed) return; // the page was left while the job ran
    afterNextRender(() => {
      const active = this.document.activeElement;
      const next = target()?.nativeElement;
      // A person who went on to something else while the job ran keeps the focus there.
      if (next && (!active || active.contains(next))) next.focus();
    }, { injector: this.injector });
  }

  private closePreview() {
    const url = this.previewUrl();
    this.previewUrl.set(null);
    if (url) URL.revokeObjectURL(url);
  }

  private clearOutput() {
    const o = this.output();
    this.output.set(null);
    if (o) URL.revokeObjectURL(o.url);
  }
}
