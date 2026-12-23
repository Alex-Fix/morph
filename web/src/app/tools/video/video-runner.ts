import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { TrimJob, TrimResult } from './video-trim';
import { VideoJob, VideoResult } from './video-format';

export const VIDEO_RUNNER = new InjectionToken<ToolRunner<VideoJob, VideoResult>>('VIDEO_RUNNER', {
  factory: () =>
    new WorkerToolRunner<VideoJob, VideoResult>(
      () => new Worker(new URL('./video.worker', import.meta.url), { type: 'module' }),
    ),
});

export const TRIM_RUNNER = new InjectionToken<ToolRunner<TrimJob, TrimResult>>('TRIM_RUNNER', {
  factory: () =>
    new WorkerToolRunner<TrimJob, TrimResult>(
      () => new Worker(new URL('./video-trim.worker', import.meta.url), { type: 'module' }),
    ),
});
