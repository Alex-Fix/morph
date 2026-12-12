import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { JsonJob, JsonResult } from '../domain/json-format';

export const JSON_RUNNER = new InjectionToken<ToolRunner<JsonJob, JsonResult>>('JSON_RUNNER', {
  factory: () =>
    new WorkerToolRunner<JsonJob, JsonResult>(
      () => new Worker(new URL('./json.worker', import.meta.url), { type: 'module' }),
    ),
});
