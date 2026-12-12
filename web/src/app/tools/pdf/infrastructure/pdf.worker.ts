/// <reference lib="webworker" />
import { serveTool } from '../../../core/tool-runner/worker-host';
import { PdfJob, PdfOutput } from '../domain/pdf-job';
import { runPdf } from './pdf-ops';

serveTool<PdfJob, PdfOutput>((job, progress) => runPdf(job, progress));
