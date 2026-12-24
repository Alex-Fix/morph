import { Injectable, inject } from '@angular/core';
import { knownExt } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { ffmpegBaseUrl } from '../../shared/ffmpeg/ffmpeg-assets';
import { ffmpegMissing } from '../../shared/ffmpeg/ffmpeg-missing';
import { AudioFormat, AudioResult, Bitrate, Trim, converterId, inputExtOf, resultExt } from './audio-format';
import { AUDIO_RUNNER } from './audio-runner';

@Injectable()
export class AudioToolService {
  private readonly runner = inject(AUDIO_RUNNER);
  private readonly stats = inject(StatsService);
  /** Offline, and ffmpeg itself is not saved. */
  readonly engineMissing = ffmpegMissing();

  /** Only extensions, converter id and byte size are reported. */
  async convert(file: File, to: AudioFormat, bitrate: Bitrate, trim: Trim, copy: boolean, options?: RunOptions): Promise<AudioResult> {
    const inputExt = inputExtOf(file.name);
    const statsExt = knownExt(inputExt, 'unknown');
    const outputExt = resultExt({ inputExt, to, copy });
    const report = { tool: 'audio', converter: converterId(statsExt, copy ? `${outputExt}-copy` : to), inputExt: statsExt, outputExt, sizeBytes: file.size };
    const coreBaseUrl = ffmpegBaseUrl();
    try {
      const result = await this.runner.run({ blob: file, inputExt, to, bitrate, trim, copy, coreBaseUrl }, options);
      void this.stats.record(report);
      return result;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...report, error });
      throw error;
    }
  }
}
