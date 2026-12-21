import { InjectionToken } from '@angular/core';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { BgJob, BgResult } from './bg-job';

/** One worker holds the loaded model. Cancelling terminates it; the next run starts a new one (and loads the model again). */
export const BGREMOVE_RUNNER = new InjectionToken<WorkerToolRunner<BgJob, BgResult>>('BGREMOVE_RUNNER', {
  factory: () =>
    new WorkerToolRunner<BgJob, BgResult>(
      () => new Worker(new URL('./bgremove.worker', import.meta.url), { type: 'module' }),
    ),
});
