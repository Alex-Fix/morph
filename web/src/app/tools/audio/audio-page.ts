import { RouterLink } from '@angular/router';
import { OfflineService } from '../../core/offline/offline.service';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { AudioToolService } from './audio-tool.service';
import { AUDIO_FORMATS, AudioError, AudioFormat, BITRATES, Bitrate, checkTrim, copyExtOf, formatBytes, hasBitrate, inputExtOf, isMediaFile, labelOf, outputName, parseTime } from './audio-format';
import { Decoded, decodeForWaveform } from './audio-decode';
import { SelectionPlayer } from './selection-player';
import { WaveformTrim } from './waveform-trim';
import { Peaks, formatClock } from './waveform';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';

interface Output { blob: Blob; url: string; name: string; label: string }
interface Wave { peaks: Peaks; duration: number }

@Component({
  selector: 'app-audio-page',
  imports: [FormsModule, RouterLink, WaveformTrim],
  providers: [AudioToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audio-page.html',
  styleUrl: '../../shared/tool-page.scss',
})
export class AudioPage {
  private readonly tool = inject(AudioToolService);
  protected readonly offline = inject(OfflineService);
  protected readonly i18n = inject(I18n);
  private abort?: AbortController;
  private player: SelectionPlayer | null = null;
  private loadId = 0;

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
  protected readonly progress = signal(0);
  protected readonly dragging = signal(false);
  protected readonly copy = signal(false);
  protected readonly wave = signal<Wave | null>(null);
  protected readonly waveLoading = signal(false);
  protected readonly waveLarge = signal(false);
  protected readonly playhead = signal<number | null>(null);
  protected readonly playing = computed(() => this.playhead() !== null);
  protected readonly copyExt = computed(() => (this.file() ? copyExtOf(inputExtOf(this.file()!.name)) : null));
  protected readonly useCopy = computed(() => this.copy() && this.copyExt() !== null);
  protected readonly selection = computed(() => {
    const w = this.wave();
    if (!w) return null;
    const d = w.duration;
    let start = 0;
    let end = d;
    try { start = parseTime(this.startText()) ?? 0; end = parseTime(this.endText()) ?? d; } catch { return { start: 0, end: d }; }
    start = Math.min(Math.max(0, start), d);
    end = Math.min(Math.max(0, end), d);
    return end > start ? { start, end } : { start: 0, end: d };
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
      checkTrim(parseTime(this.startText()), parseTime(this.endText()));
      return null;
    } catch (e) {
      return e instanceof AudioError ? e.message : 'Check the times.';
    }
  });
  protected readonly ext = computed(() => (this.file() ? inputExtOf(this.file()!.name).toUpperCase() : ''));

  constructor() {
    const held = inject(FileHandoff).take('audio');
    if (held) this.load(held[0]);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.loadId++;
      this.dropWave();
      this.revoke();
    });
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
    if (this.busy()) return;
    if (!isMediaFile(f.type, f.name)) {
      this.error.set('Please choose an audio or video file.');
      return;
    }
    this.error.set(null);
    this.clearOutput();
    this.dropWave();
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
    if (this.busy()) return;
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
    if (this.busy()) return;
    this.player?.stop();
    sig.set(v);
    this.clearOutput();
  }

  protected cancel() {
    this.abort?.abort();
  }

  protected async convert() {
    const f = this.file();
    if (!f || this.busy() || this.trimError()) return;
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
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) {
        this.error.set(e instanceof Error ? e.message : 'Could not convert this file.');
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
