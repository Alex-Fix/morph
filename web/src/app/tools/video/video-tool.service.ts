import { Injectable, inject } from '@angular/core';
import { knownExt } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { converterId, extOf, inputExtOf, VideoFormat, VideoResult } from './video-format';
import { TRIM_RUNNER, VIDEO_RUNNER } from './video-runner';
import { TrimResult, trimInputExt, trimOutputExt } from './video-trim';
import { ffmpegBaseUrl } from '../../shared/ffmpeg/ffmpeg-assets';
import { ffmpegMissing } from '../../shared/ffmpeg/ffmpeg-missing';
import { Trim } from '../../shared/media/media-time';

@Injectable()
export class VideoToolService {
  private readonly runner = inject(VIDEO_RUNNER);
  private readonly trimRunner = inject(TRIM_RUNNER);
  private readonly stats = inject(StatsService);
  /** Offline, and ffmpeg itself is not saved. */
  readonly engineMissing = ffmpegMissing();

  /** Only extensions, converter id and byte size are reported; names and content never leave this method. */
  async convert(file: File, to: VideoFormat, options?: RunOptions): Promise<VideoResult> {
    const inputExt = inputExtOf(file.name);
    const statsExt = knownExt(inputExt, 'unknown');
    const report = { tool: 'video', converter: converterId(statsExt, to), inputExt: statsExt, outputExt: extOf(to), sizeBytes: file.size };
    const coreBaseUrl = ffmpegBaseUrl();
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
    const report = { tool: 'video', converter: exact ? 'trim-exact' : 'trim-copy', inputExt: knownExt(inputExt, 'unknown'), outputExt: trimOutputExt(inputExt, exact), sizeBytes: file.size };
    const coreBaseUrl = ffmpegBaseUrl();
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
