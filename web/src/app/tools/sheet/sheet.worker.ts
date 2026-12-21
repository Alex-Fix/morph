/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { runSheetJob, SheetJob, SheetResult } from './sheet-job';

serveTool<SheetJob, SheetResult>((job) => runSheetJob(job));
