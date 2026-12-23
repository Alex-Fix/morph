import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { FFMPEG_NOTICE_URL } from '../../shared/ffmpeg/ffmpeg-assets';
import { AudioToolService } from './audio-tool.service';
import { AUDIO_FORMATS, AudioError, AudioFormat, BITRATES, Bitrate, checkTrim, copyExtOf, formatBytes, hasBitrate, inputExtOf, isMediaFile, labelOf, outputName, parseTime } from './audio-format';
import { Decoded, decodeForWaveform } from '../../shared/media/media-decode';
import { SelectionPlayer } from './selection-player';
import { WaveformTrim } from '../../shared/media/waveform-trim';
import { TranscribePanel } from './transcribe-panel';
import { Peaks, formatClock, minGap, usesFineSteps } from '../../shared/media/waveform';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { followTab } from '../../core/search/follow-tab';
import { Tab } from '../../core/search/tabs';
import { ResultArea, resultView } from '../../shared/result-view';

interface Output { blob: Blob; url: string; name: string; label: string }
interface Wave { peaks: Peaks; duration: number }

@Component({
  selector: 'app-audio-page',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, WaveformTrim, TranscribePanel, ResultArea],
  providers: [AudioToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audio-page.html',
  styleUrls: ['../../shared/tool-page.scss', './audio-page.scss'],
})
export class AudioPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  private readonly tool = inject(AudioToolService);
  protected readonly engineMissing = this.tool.engineMissing;
  protected readonly i18n = inject(I18n);
  protected readonly noticeUrl = FFMPEG_NOTICE_URL;
  private abort?: AbortController;
  private player: SelectionPlayer | null = null;
  private loadId = 0;

  protected readonly mode = signal<Tab<'audio'>>('convert');
  protected readonly formats = AUDIO_FORMATS;
  protected readonly bitrates = BITRATES;
  protected readonly label = labelOf;
  protected readonly bytes = formatBytes;
  protected readonly file = signal<File | null>(null);
  protected readonly output = signal<Output | null>(null);
  protected readonly target = signal<AudioFormat>('mp3');
  protected readonly bitrate = signal<Bitrate>(192);
  protected readonly startText = signal('');
  protected readonly endText = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** True while the transcriber works; the file, the selection and the mode are locked then. */
  protected readonly sttBusy = signal(false);
  protected readonly locked = computed(() => this.busy() || this.sttBusy());
  protected readonly progress = signal(0);
  protected readonly dragging = signal(false);
  protected readonly copy = signal(false);
  protected readonly wave = signal<Wave | null>(null);
  protected readonly fineSteps = computed(() => usesFineSteps(this.wave()?.duration ?? 0));
  protected readonly waveLoading = signal(false);
  protected readonly waveLarge = signal(false);
  protected readonly waveNone = signal(false);
  protected readonly playhead = signal<number | null>(null);
  protected readonly playing = computed(() => this.playhead() !== null);
  protected readonly copyExt = computed(() => (this.file() ? copyExtOf(inputExtOf(this.file()!.name)) : null));
  protected readonly useCopy = computed(() => this.copy() && this.copyExt() !== null);
  /** The last times that were valid, so the handles stay put while a field holds something unusable. */
  private readonly validStart = signal(0);
  private readonly validEnd = signal<number | null>(null);
  private lastSelection: { start: number; end: number } | null = null;
  protected readonly selection = computed(() => {
    const w = this.wave();
    if (!w) return null;
    const d = w.duration;
    const start = Math.min(Math.max(0, this.validStart()), d);
    const end = this.validEnd() === null ? d : Math.min(Math.max(0, this.validEnd()!), d);
    if (end - start >= minGap(d) - 1e-6) return (this.lastSelection = { start, end });
    return this.lastSelection ?? { start: 0, end: d };
  });
  protected readonly selectedText = computed(() => {
    const s = this.selection();
    return s ? this.i18n.t('Selected: {start} to {end} ({length})', { start: formatClock(s.start), end: formatClock(s.end), length: formatClock(s.end - s.start) }) : '';
  });
  protected readonly hasSelection = computed(() => this.startText().trim() !== '' || this.endText().trim() !== '');
  protected readonly showBitrate = computed(() => hasBitrate(this.target()));
  protected readonly pct = computed(() => Math.round(this.progress() * 100));
  protected readonly trimError = computed(() => {
    try {
      const start = parseTime(this.startText());
      checkTrim(start, parseTime(this.endText()));
      const d = this.wave()?.duration;
      if (d !== undefined && start !== null && start >= d) return 'The start is after the end of the file.';
      return null;
    } catch (e) {
      return e instanceof AudioError ? e.message : 'Check the times.';
    }
  });
  /** The chosen part as numbers for the transcriber; a field that cannot be read counts as not set (and trimError blocks the start). */
  protected readonly rangeStart = computed(() => { try { return parseTime(this.startText()); } catch { return null; } });
  protected readonly rangeEnd = computed(() => { try { return parseTime(this.endText()); } catch { return null; } });
  protected readonly ext = computed(() => (this.file() ? inputExtOf(this.file()!.name).toUpperCase() : ''));

  constructor() {
    effect(() => { try { this.validStart.set(parseTime(this.startText()) ?? 0); } catch { /* keep the last valid time */ } });
    effect(() => { try { this.validEnd.set(parseTime(this.endText())); } catch { /* keep the last valid time */ } });
    const held = inject(FileHandoff).take('audio');
    if (held) this.load(held[0]);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.loadId++;
      this.dropWave();
      this.revoke();
    });
    followTab('audio', (tab) => this.setMode(tab));
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) this.load(f);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) this.load(f);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  private load(f: File) {
    if (this.locked()) return;
    if (!isMediaFile(f.type, f.name)) {
      this.error.set('Please choose an audio or video file.');
      return;
    }
    this.error.set(null);
    this.clearOutput();
    this.dropWave();
    this.copy.set(false);
    this.startText.set('');
    this.endText.set('');
    this.file.set(f);
    void this.loadWave(f);
  }

  private async loadWave(f: File) {
    const id = ++this.loadId;
    this.waveLoading.set(true);
    const r = await decodeForWaveform(f);
    if (id !== this.loadId) {
      if (r.kind === 'ok') void r.decoded.ctx.close();
      return;
    }
    this.waveLoading.set(false);
    if (r.kind === 'large') this.waveLarge.set(true);
    if (r.kind === 'none') this.waveNone.set(true);
    if (r.kind === 'ok') this.showWave(r.decoded);
  }

  private showWave(d: Decoded) {
    this.player = new SelectionPlayer(d.ctx, d.buffer, (t) => this.playhead.set(t));
    this.wave.set({ peaks: d.peaks, duration: d.buffer.duration });
  }

  private dropWave() {
    this.player?.dispose();
    this.player = null;
    this.playhead.set(null);
    this.wave.set(null);
    this.waveLarge.set(false);
    this.waveNone.set(false);
    this.lastSelection = null;
    this.waveLoading.set(false);
  }

  protected setStart(t: number) {
    this.set(this.startText, t <= 0 ? '' : formatClock(t));
  }

  protected setEnd(t: number) {
    const d = this.wave()?.duration ?? 0;
    this.set(this.endText, t >= d - 0.05 ? '' : formatClock(t));
  }

  protected resetSelection() {
    if (this.locked()) return;
    this.player?.stop();
    this.startText.set('');
    this.endText.set('');
    this.clearOutput();
  }

  protected togglePlay() {
    if (this.playing()) { this.player?.stop(); return; }
    const s = this.selection();
    if (s) void this.player?.play(s.start, s.end).catch(() => this.playhead.set(null));
  }

  protected onCopy(ev: Event) {
    this.set(this.copy, (ev.target as HTMLInputElement).checked);
  }

  protected set<T>(sig: { set(v: T): void }, v: T) {
    if (this.locked()) return;
    this.player?.stop();
    this.error.set(null);
    sig.set(v);
    this.clearOutput();
  }

  protected setMode(m: Tab<'audio'>) {
    if (this.locked()) return;
    this.player?.stop();
    this.mode.set(m);
  }

  protected cancel() {
    this.abort?.abort();
  }

  protected async convert() {
    const f = this.file();
    if (!f || this.busy() || this.trimError()) return;
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    this.player?.stop();
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.clearOutput();
    const copy = this.useCopy();
    try {
      const trim = checkTrim(parseTime(this.startText()), parseTime(this.endText()));
      const to = this.target();
      const r = await this.tool.convert(f, to, this.bitrate(), trim, copy, { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) });
      const ext = copy ? this.copyExt()! : to;
      this.output.set({ blob: r.blob, url: URL.createObjectURL(r.blob), name: outputName(f.name, ext), label: copy ? this.i18n.t('{ext} (original quality)', { ext: ext.toUpperCase() }) : this.i18n.t(labelOf(to)) });
      this.view.show();
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) {
        this.error.set(e instanceof Error ? e.message : 'Could not convert this file.');
        this.view.error();
        // The format choices come back, so the message can point to them.
        if (copy && e instanceof ToolError && e.kind === 'copy_failed') this.copy.set(false);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private clearOutput() {
    this.revoke();
    this.output.set(null);
  }

  private revoke() {
    const o = this.output();
    if (o) URL.revokeObjectURL(o.url);
  }
}
