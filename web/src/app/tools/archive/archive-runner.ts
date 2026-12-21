import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { ArchiveJob, ArchiveResult } from './archive-job';

export const ARCHIVE_RUNNER = new InjectionToken<ToolRunner<ArchiveJob, ArchiveResult>>('ARCHIVE_RUNNER', {
  factory: () =>
    new WorkerToolRunner<ArchiveJob, ArchiveResult>(
      () => new Worker(new URL('./archive.worker', import.meta.url), { type: 'module' }),
    ),
});
