import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { VideoJob, VideoResult } from '../domain/video-format';

export const VIDEO_RUNNER = new InjectionToken<ToolRunner<VideoJob, VideoResult>>('VIDEO_RUNNER', {
  factory: () =>
    new WorkerToolRunner<VideoJob, VideoResult>(
      () => new Worker(new URL('./video.worker', import.meta.url), { type: 'module' }),
    ),
});
