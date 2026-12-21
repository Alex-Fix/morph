import { InjectionToken } from '@angular/core';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { PythonJob, PythonResult } from './python-job';

/** One worker holds the loaded interpreter between runs. Stop and the time limit terminate it; the next run starts a fresh one. */
export const PYTHON_RUNNER = new InjectionToken<WorkerToolRunner<PythonJob, PythonResult>>('PYTHON_RUNNER', {
  factory: () =>
    new WorkerToolRunner<PythonJob, PythonResult>(
      () => new Worker(new URL('./python.worker', import.meta.url), { type: 'module' }),
    ),
});
