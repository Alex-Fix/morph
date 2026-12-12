import { Injectable, inject } from '@angular/core';
import { StatsService } from '../../../core/stats/stats.service';
import { JsonJob, JsonResult } from '../domain/json-format';
import { JSON_RUNNER } from '../infrastructure/json-runner';

@Injectable()
export class JsonToolService {
  private readonly runner = inject(JSON_RUNNER);
  private readonly stats = inject(StatsService);

  async run(job: JsonJob): Promise<JsonResult> {
    const report = { tool: 'json', converter: job.mode, inputExt: 'json', outputExt: 'json' };
    const size = new Blob([job.text]).size;
    try {
      const result = await this.runner.run(job);
      void this.stats.record({ ...report, sizeBytes: size });
      return result;
    } catch (error) {
      void this.stats.record({ ...report, sizeBytes: size, error });
      throw error;
    }
  }
}
