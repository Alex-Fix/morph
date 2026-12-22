import { InjectionToken } from '@angular/core';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { JsJob, JsResult } from './js-job';

/** One worker holds the loaded engine between runs (each run still gets a fresh runtime). Stop and the hard time limit terminate it. */
export const JAVASCRIPT_RUNNER = new InjectionToken<WorkerToolRunner<JsJob, JsResult>>('JAVASCRIPT_RUNNER', {
  factory: () =>
    new WorkerToolRunner<JsJob, JsResult>(
      () => new Worker(new URL('./javascript.worker', import.meta.url), { type: 'module' }),
    ),
});
