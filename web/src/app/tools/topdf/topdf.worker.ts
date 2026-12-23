/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { loadFont } from '../../shared/pdf/load-font';
import { PdfJob, PdfResult, makePdf } from './render-pdf';

serveTool<PdfJob, PdfResult>((job) => makePdf(job, { loadFont }));
