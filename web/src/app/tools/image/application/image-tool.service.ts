import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../../core/tool-runner/tool-runner';
import { converterId, extOf, ImageFormat, ImageResult } from '../domain/image-format';
import { IMAGE_RUNNER } from '../infrastructure/image-runner';

@Injectable()
export class ImageToolService {
  private readonly runner = inject(IMAGE_RUNNER);
  private readonly stats = inject(StatsService);
  /** Quality-slider re-encodes of the same source count as one use. */
  private readonly counted = new WeakSet<Blob>();

  /** Only formats and the byte size are reported; file names and pixels never leave this method. */
  async convert(
    file: Blob,
    from: ImageFormat,
    to: ImageFormat,
    quality: number,
    options?: RunOptions,
  ): Promise<ImageResult> {
    const report = { tool: 'image', converter: converterId(from, to), inputExt: extOf(from), outputExt: extOf(to), sizeBytes: file.size };
    try {
      const result = await this.runner.run({ blob: file, to, quality }, options);
      if (!this.counted.has(file)) {
        this.counted.add(file);
        void this.stats.record(report);
      }
      return result;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...report, error });
      throw error;
    }
  }
}
