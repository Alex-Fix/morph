import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { PdfJob, PdfOutput } from '../domain/pdf-job';

export const PDF_RUNNER = new InjectionToken<ToolRunner<PdfJob, PdfOutput>>('PDF_RUNNER', {
  factory: () =>
    new WorkerToolRunner<PdfJob, PdfOutput>(
      () => new Worker(new URL('./pdf.worker', import.meta.url), { type: 'module' }),
    ),
});
