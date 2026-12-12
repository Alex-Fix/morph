import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { CsvJob, CsvResult } from '../domain/csv-parse';

export const CSV_RUNNER = new InjectionToken<ToolRunner<CsvJob, CsvResult>>('CSV_RUNNER', {
  factory: () =>
    new WorkerToolRunner<CsvJob, CsvResult>(
      () => new Worker(new URL('./csv.worker', import.meta.url), { type: 'module' }),
    ),
});
