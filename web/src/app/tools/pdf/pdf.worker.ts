/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { PdfJob, PdfOutput } from './pdf-job';
import { jpegRecodeSupported, recodeJpeg } from './jpeg-recode';
import { runPdf } from './pdf-ops';

serveTool<PdfJob, PdfOutput>((job, progress) => runPdf(job, progress, jpegRecodeSupported() ? recodeJpeg : undefined));
