import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { SheetJob, SheetResult } from './sheet-job';

export const SHEET_RUNNER = new InjectionToken<ToolRunner<SheetJob, SheetResult>>('SHEET_RUNNER', {
  factory: () =>
    new WorkerToolRunner<SheetJob, SheetResult>(
      () => new Worker(new URL('./sheet.worker', import.meta.url), { type: 'module' }),
    ),
});
