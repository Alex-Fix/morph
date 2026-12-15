import { RouterLink } from '@angular/router';
import { OfflineService } from '../../core/offline/offline.service';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { AudioToolService } from './audio-tool.service';
import { AUDIO_FORMATS, AudioError, AudioFormat, BITRATES, Bitrate, checkTrim, formatBytes, hasBitrate, inputExtOf, isMediaFile, labelOf, outputName, parseTime } from './audio-format';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';

interface Output { blob: Blob; url: string; name: string }

@Component({
  selector: 'app-audio-page',
  imports: [FormsModule, RouterLink],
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
    this.file.set(f);
  }

  protected set<T>(sig: { set(v: T): void }, v: T) {
    if (this.busy()) return;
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
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.clearOutput();
    try {
      const trim = checkTrim(parseTime(this.startText()), parseTime(this.endText()));
      const to = this.target();
      const r = await this.tool.convert(f, to, this.bitrate(), trim, { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) });
      this.output.set({ blob: r.blob, url: URL.createObjectURL(r.blob), name: outputName(f.name, to) });
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) this.error.set(e instanceof Error ? e.message : 'Could not convert this file.');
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
