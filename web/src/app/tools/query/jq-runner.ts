import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { QueryJob, QueryResult } from './query';

/** JSONPath and jq both run in one worker, which is stopped (and started again on the next run) when a query takes too long. */
export const QUERY_RUNNER = new InjectionToken<ToolRunner<QueryJob, QueryResult>>('QUERY_RUNNER', {
  factory: () =>
    new WorkerToolRunner<QueryJob, QueryResult>(
      () => new Worker(new URL('./jq.worker', import.meta.url), { type: 'module' }),
    ),
});
