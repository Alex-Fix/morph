import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../../core/tool-runner/tool-runner';
import { PageRange } from '../domain/page-ranges';
import { PdfOutput, Rotation } from '../domain/pdf-job';
import { PDF_RUNNER } from '../infrastructure/pdf-runner';

@Injectable()
export class PdfToolService {
  private readonly runner = inject(PDF_RUNNER);
  private readonly stats = inject(StatsService);

  /** Page count of a PDF. Not reported as usage. */
  async pageCount(file: Blob, options?: RunOptions): Promise<number> {
    const out = await this.runner.run({ op: 'inspect', file }, options);
    return out.files[0].pages;
  }

  async merge(files: Blob[], options?: RunOptions): Promise<PdfOutput> {
    const size = files.reduce((n, f) => n + f.size, 0);
    return this.report('merge', size, () => this.runner.run({ op: 'merge', files }, options));
  }

  async split(file: Blob, ranges: PageRange[], mode: 'separate' | 'single', options?: RunOptions): Promise<PdfOutput> {
    return this.report('split', file.size, () => this.runner.run({ op: 'split', file, ranges, mode }, options));
  }

  async organize(file: Blob, ranges: PageRange[] | null, rotate: Rotation, reverse: boolean, options?: RunOptions): Promise<PdfOutput> {
    return this.report('organize', file.size, () => this.runner.run({ op: 'organize', file, ranges, rotate, reverse }, options));
  }

  /** Only tool, converter, extensions and total byte size are reported. */
  private async report(converter: 'merge' | 'split' | 'organize', sizeBytes: number, run: () => Promise<PdfOutput>) {
    const base = { tool: 'pdf', converter, inputExt: 'pdf', outputExt: 'pdf', sizeBytes };
    try {
      const out = await run();
      void this.stats.record(base);
      return out;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...base, error });
      throw error;
    }
  }
}
