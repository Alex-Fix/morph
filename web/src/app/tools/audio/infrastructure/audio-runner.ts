import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { AudioJob, AudioResult } from '../domain/audio-format';

export const AUDIO_RUNNER = new InjectionToken<ToolRunner<AudioJob, AudioResult>>('AUDIO_RUNNER', {
  factory: () =>
    new WorkerToolRunner<AudioJob, AudioResult>(
      () => new Worker(new URL('./audio.worker', import.meta.url), { type: 'module' }),
    ),
});
