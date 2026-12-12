import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../../core/tool-runner/tool-runner';
import { converterId, extOf, FFMPEG_CORE_VERSION, inputExtOf, VideoFormat, VideoResult } from '../domain/video-format';
import { VIDEO_RUNNER } from '../infrastructure/video-runner';

@Injectable()
export class VideoToolService {
  private readonly runner = inject(VIDEO_RUNNER);
  private readonly stats = inject(StatsService);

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
}
