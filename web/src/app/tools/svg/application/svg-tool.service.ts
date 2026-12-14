import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';

@Injectable()
export class SvgToolService {
  private readonly stats = inject(StatsService);

  /** Reports sizes only, never the markup. */
  recordSave(inputBytes: number): void {
    void this.stats.record({ tool: 'svg', converter: 'svg-optimize', inputExt: 'svg', outputExt: 'svg', sizeBytes: inputBytes });
  }
}
