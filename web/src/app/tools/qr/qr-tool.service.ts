import { Injectable, inject } from '@angular/core';
import { sizeBand } from '../../core/extension/extension-protocol';
import { StatsService } from '../../core/stats/stats.service';

@Injectable()
export class QrToolService {
  private readonly stats = inject(StatsService);

  /** Reports the output format and a rough size band of the text (not its exact length), never the text. */
  recordSave(format: 'png' | 'svg', textBytes: number): void {
    void this.stats.record({ tool: 'qr', converter: `text-to-${format}`, inputExt: 'txt', outputExt: format, sizeBytes: sizeBand(textBytes) });
  }
}
