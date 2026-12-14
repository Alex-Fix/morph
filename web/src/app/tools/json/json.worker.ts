/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { formatJson, JsonJob, JsonResult } from './json-format';

serveTool<JsonJob, JsonResult>((job) => formatJson(job));
