import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { FFMPEG_NOTICE_URL } from '../../shared/ffmpeg/ffmpeg-assets';
import { VideoToolService } from './video-tool.service';
import { VIDEO_FORMATS, VideoFormat, formatBytes, inputExtOf, isVideoFile, labelOf, outputName } from './video-format';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';
import { followTab } from '../../core/search/follow-tab';
import { Tab, tabList } from '../../core/search/tabs';
import { VideoTrimPanel } from './video-trim-panel';
import { ResultArea, resultView } from '../../shared/result-view';

interface Output {
  blob: Blob;
  url: string;
  name: string;
}

@Component({
  selector: 'app-video-page',
  imports: [RouterLink, VideoTrimPanel, ResultArea],
  providers: [VideoToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-page.html',
  styleUrl: './video-page.scss',
})
export class VideoPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly tool = inject(VideoToolService);
  protected readonly i18n = inject(I18n);
  protected readonly noticeUrl = FFMPEG_NOTICE_URL;

  protected readonly modes = tabList('video');
  protected readonly mode = signal<Tab<'video'>>('convert');
  protected readonly file = signal<File | null>(null);
  protected readonly output = signal<Output | null>(null);
  protected readonly target = signal<VideoFormat>('mp4');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  /** The Trim tab is made when it is first opened and then kept, so a look at Convert does not throw the work away. */
  protected readonly trimOpened = signal(false);
  /** True while the Trim tab works; the file and the tab are locked then. */
  protected readonly trimBusy = signal(false);
  protected readonly locked = computed(() => this.busy() || this.trimBusy());
  protected readonly progress = signal(0);
  protected readonly dragging = signal(false);

  protected readonly formats = VIDEO_FORMATS;
  protected readonly label = labelOf;
  protected readonly bytes = formatBytes;
  protected readonly pct = computed(() => Math.round(this.progress() * 100));
  protected readonly inputExt = computed(() => {
    const f = this.file();
    return f ? inputExtOf(f.name).toUpperCase() : '';
  });

  private abort?: AbortController;

  constructor() {
    const held = inject(FileHandoff).take('video');
    if (held) this.load(held[0]);
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.revokeOutput();
    });
    followTab('video', (tab) => this.setMode(tab));
  }

  protected setMode(m: Tab<'video'>) {
    if (this.locked()) return;
    this.mode.set(m);
    if (m === 'trim') this.trimOpened.set(true);
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) this.load(file);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file) this.load(file);
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  protected setTarget(f: VideoFormat) {
    if (this.busy()) return;
    this.target.set(f);
    this.revokeOutput();
    this.output.set(null);
  }

  protected cancel() {
    this.abort?.abort();
  }

  private load(file: File) {
    if (this.locked()) return;
    this.view.cancel();
    if (!isVideoFile(file.type, file.name)) {
      this.error.set('Please choose a video file.');
      this.view.error();
      return;
    }
    this.error.set(null);
    this.revokeOutput();
    this.output.set(null);
    this.trimOpened.set(this.mode() === 'trim');
    this.file.set(file);
  }

  protected async convert() {
    const file = this.file();
    if (!file || this.busy()) return;
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    this.busy.set(true);
    this.progress.set(0);
    this.error.set(null);
    this.revokeOutput();
    this.output.set(null);
    try {
      const to = this.target();
      const result = await this.tool.convert(file, to, { signal: ctrl.signal, onProgress: (p) => this.progress.set(p) });
      this.output.set({ blob: result.blob, url: URL.createObjectURL(result.blob), name: outputName(file.name, to) }); // name used locally only
      this.view.show();
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) {
        this.error.set(e instanceof Error ? e.message : 'Could not convert this video.');
        this.view.error();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private revokeOutput() {
    const o = this.output();
    if (o) URL.revokeObjectURL(o.url);
  }
}
