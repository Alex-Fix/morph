import { Injectable, inject } from '@angular/core';
import { NOT_TEXT, looksBinary } from '../../../core/files/text-guard';
import { StatsService } from '../../../core/stats/stats.service';
import { CsvResult } from '../domain/csv-parse';
import { CSV_RUNNER } from '../infrastructure/csv-runner';

@Injectable()
export class CsvToolService {
  private readonly runner = inject(CSV_RUNNER);
  private readonly stats = inject(StatsService);

  /** Only the size is reported; the file name and content never leave this method. */
  async open(file: File): Promise<CsvResult> {
    const text = await file.text();
    if (looksBinary(text)) throw new Error(NOT_TEXT);
    return this.openText(text, file.size);
  }

  /** Pasted text: same path as a file. Only the byte size is reported. */
  async openText(text: string, sizeBytes = new Blob([text]).size): Promise<CsvResult> {
    const report = { tool: 'csv', converter: 'view', inputExt: 'csv', sizeBytes };
    try {
      const result = await this.runner.run({ text });
      void this.stats.record(report);
      return result;
    } catch (error) {
      void this.stats.record({ ...report, error });
      throw error;
    }
  }

  /** After a download: only the format and byte size are reported, never the content or the file name. */
  recordExport(format: string, sizeBytes: number): void {
    void this.stats.record({ tool: 'csv', converter: 'edit', inputExt: 'csv', outputExt: format, sizeBytes });
  }
}
