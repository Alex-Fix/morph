import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { FFMPEG_CORE_VERSION } from '../video/video-format';
import { AudioFormat, AudioResult, Bitrate, Trim, converterId, inputExtOf, resultExt } from './audio-format';
import { AUDIO_RUNNER } from './audio-runner';

@Injectable()
export class AudioToolService {
  private readonly runner = inject(AUDIO_RUNNER);
  private readonly stats = inject(StatsService);

  /** Only extensions, converter id and byte size are reported. */
  async convert(file: File, to: AudioFormat, bitrate: Bitrate, trim: Trim, copy: boolean, options?: RunOptions): Promise<AudioResult> {
    const inputExt = inputExtOf(file.name);
    const outputExt = resultExt({ inputExt, to, copy });
    const report = { tool: 'audio', converter: converterId(inputExt, copy ? `${outputExt}-copy` : to), inputExt, outputExt, sizeBytes: file.size };
    const coreBaseUrl = new URL(`ffmpeg/${FFMPEG_CORE_VERSION}/`, document.baseURI).href;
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
