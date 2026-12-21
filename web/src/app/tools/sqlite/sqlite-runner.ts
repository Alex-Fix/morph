import { InjectionToken } from '@angular/core';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { SqliteJob, SqliteResult } from './sqlite-job';

/** One worker holds the open database. Cancelling terminates it, which drops the database: the page then opens its last saved copy again. */
export const SQLITE_RUNNER = new InjectionToken<WorkerToolRunner<SqliteJob, SqliteResult>>('SQLITE_RUNNER', {
  factory: () =>
    new WorkerToolRunner<SqliteJob, SqliteResult>(
      () => new Worker(new URL('./sqlite.worker', import.meta.url), { type: 'module' }),
    ),
});
