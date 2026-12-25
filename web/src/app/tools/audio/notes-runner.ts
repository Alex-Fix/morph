import { InjectionToken } from '@angular/core';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { NotesJob, NotesResult } from './notes-job';

export const NOTES_RUNNER = new InjectionToken<ToolRunner<NotesJob, NotesResult> & { dispose?(): void }>('NOTES_RUNNER', {
  factory: () => new WorkerToolRunner<NotesJob, NotesResult>(() => new Worker(new URL('./notes.worker', import.meta.url), { type: 'module' })),
});
