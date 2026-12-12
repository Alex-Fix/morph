/// <reference lib="webworker" />
import { serveTool } from '../../../core/tool-runner/worker-host';
import { CsvJob, CsvResult, parseCsv } from '../domain/csv-parse';

serveTool<CsvJob, CsvResult>((job) => parseCsv(job));
