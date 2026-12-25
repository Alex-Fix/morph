import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { PianoJob, PianoResult } from './piano-job';

export const PIANO_RUNNER = new InjectionToken<ToolRunner<PianoJob, PianoResult> & { dispose?(): void }>('PIANO_RUNNER', {
  factory: () => new WorkerToolRunner<PianoJob, PianoResult>(() => new Worker(new URL('./piano.worker', import.meta.url), { type: 'module' })),
});
