import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { RegexJob, RegexResult } from '../domain/regex';

export const REGEX_RUNNER = new InjectionToken<ToolRunner<RegexJob, RegexResult>>('REGEX_RUNNER', {
  factory: () =>
    new WorkerToolRunner<RegexJob, RegexResult>(
      () => new Worker(new URL('./regex.worker', import.meta.url), { type: 'module' }),
    ),
});
