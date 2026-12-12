import { InjectionToken } from '@angular/core';
import { ToolRunner } from '../../../core/tool-runner/tool-runner';
import { WorkerToolRunner } from '../../../core/tool-runner/worker-tool-runner';
import { ImageJob, ImageResult } from '../domain/image-format';

export const IMAGE_RUNNER = new InjectionToken<ToolRunner<ImageJob, ImageResult>>('IMAGE_RUNNER', {
  factory: () =>
    new WorkerToolRunner<ImageJob, ImageResult>(
      () => new Worker(new URL('./image.worker', import.meta.url), { type: 'module' }),
    ),
});
