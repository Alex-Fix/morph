/// <reference lib="webworker" />
import { serveTool } from '../../core/tool-runner/worker-host';
import { TrimJob, TrimResult } from './video-trim';
import { trimVideo } from './video-trim-run';

serveTool<TrimJob, TrimResult>((job, progress) => trimVideo(job, progress));
