/// <reference lib="webworker" />
import { serveTool } from '../../../core/tool-runner/worker-host';
import { RegexJob, RegexResult, runRegex } from '../domain/regex';

serveTool<RegexJob, RegexResult>((job) => runRegex(job.pattern, job.flags, job.text));
