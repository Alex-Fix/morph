import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';

@Injectable()
export class QrToolService {
  private readonly stats = inject(StatsService);

  /** Reports the output format and the text length in bytes only, never the text. */
  recordSave(format: 'png' | 'svg', textBytes: number): void {
    void this.stats.record({ tool: 'qr', converter: `text-to-${format}`, inputExt: 'txt', outputExt: format, sizeBytes: textBytes });
  }
}
