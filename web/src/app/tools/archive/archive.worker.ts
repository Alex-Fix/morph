/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { ArchiveJob, ArchiveResult, runArchiveJob } from './archive-job';

serveTool<ArchiveJob, ArchiveResult>((job) => runArchiveJob(job));
