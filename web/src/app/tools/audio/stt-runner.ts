import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { SttJob, SttResult } from './stt-protocol';

export const STT_RUNNER = new InjectionToken<ToolRunner<SttJob, SttResult>>('STT_RUNNER', {
  factory: () =>
    new WorkerToolRunner<SttJob, SttResult>(
      () => new Worker(new URL('./stt.worker', import.meta.url), { type: 'module' }),
    ),
});
