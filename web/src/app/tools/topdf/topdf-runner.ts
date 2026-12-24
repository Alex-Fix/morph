import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import type { PdfJob, PdfResult } from './render-pdf';

export const TOPDF_RUNNER = new InjectionToken<ToolRunner<PdfJob, PdfResult>>('TOPDF_RUNNER', {
  factory: () =>
    new WorkerToolRunner<PdfJob, PdfResult>(
      () => new Worker(new URL('./topdf.worker', import.meta.url), { type: 'module' }),
    ),
});
