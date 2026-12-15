import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { JqJob, JqResult } from './query';

export const JQ_RUNNER = new InjectionToken<ToolRunner<JqJob, JqResult>>('JQ_RUNNER', {
  factory: () =>
    new WorkerToolRunner<JqJob, JqResult>(
      () => new Worker(new URL('./jq.worker', import.meta.url), { type: 'module' }),
    ),
});
