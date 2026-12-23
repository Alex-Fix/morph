import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';
import { OfflineService } from '../../core/offline/offline.service';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { converterId, extOf, FFMPEG_CORE_VERSION, inputExtOf, VideoFormat, VideoResult } from './video-format';
import { TRIM_RUNNER, VIDEO_RUNNER } from './video-runner';
import { TrimResult, trimInputExt, trimOutputExt } from './video-trim';
import { Trim } from '../../shared/media/media-time';

@Injectable()
export class VideoToolService {
  private readonly runner = inject(VIDEO_RUNNER);
  private readonly trimRunner = inject(TRIM_RUNNER);
  private readonly stats = inject(StatsService);
  private readonly offline = inject(OfflineService);
  private readonly win = inject(DOCUMENT).defaultView;
  /** Offline, and ffmpeg itself is not saved. The offline page counts every large engine, which would be wrong for someone who only used this tool. */
  readonly engineMissing = signal(false);

  constructor() {
    effect(() => {
      if (this.offline.online()) this.engineMissing.set(false);
      else void this.engineSaved().then((saved) => this.engineMissing.set(!saved && !this.offline.online()));
    });
  }

  private async engineSaved(): Promise<boolean> {
    try {
      const files = ['worker/worker.js', 'ffmpeg-core.js', 'ffmpeg-core.wasm'].map((f) => new URL(`ffmpeg/${FFMPEG_CORE_VERSION}/${f}`, document.baseURI).href);
      return (await Promise.all(files.map((f) => this.win!.caches.match(f)))).every(Boolean);
    } catch {
      return false;
    }
  }


  /** Only extensions, converter id and byte size are reported; names and content never leave this method. */
  async convert(file: File, to: VideoFormat, options?: RunOptions): Promise<VideoResult> {
    const inputExt = inputExtOf(file.name);
    const report = { tool: 'video', converter: converterId(inputExt, to), inputExt, outputExt: extOf(to), sizeBytes: file.size };
    const coreBaseUrl = new URL(`ffmpeg/${FFMPEG_CORE_VERSION}/`, document.baseURI).href;
    try {
      const result = await this.runner.run({ blob: file, inputExt, to, coreBaseUrl }, options);
      void this.stats.record(report);
      return result;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...report, error });
      throw error;
    }
  }

  /** Reports the kind of file, the kind of cut and the size of the input. The times, the length and the name stay here. */
  async trim(file: File, trim: Trim, exact: boolean, options?: RunOptions): Promise<TrimResult> {
    const inputExt = trimInputExt(file.name, file.type);
    const report = { tool: 'video', converter: exact ? 'trim-exact' : 'trim-copy', inputExt, outputExt: trimOutputExt(inputExt, exact), sizeBytes: file.size };
    const coreBaseUrl = new URL(`ffmpeg/${FFMPEG_CORE_VERSION}/`, document.baseURI).href;
    try {
      const result = await this.trimRunner.run({ blob: file, inputExt, trim, exact, coreBaseUrl }, options);
      void this.stats.record(report);
      return result;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...report, error });
      throw error;
    }
  }
}
