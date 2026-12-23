import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import type { WordPdfJob, WordPdfResult } from './docx-pdf';

export const WORD_PDF_RUNNER = new InjectionToken<ToolRunner<WordPdfJob, WordPdfResult>>('WORD_PDF_RUNNER', {
  factory: () =>
    new WorkerToolRunner<WordPdfJob, WordPdfResult>(
      () => new Worker(new URL('./word-pdf.worker', import.meta.url), { type: 'module' }),
    ),
});
