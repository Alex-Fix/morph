import { DOCUMENT } from '@angular/common';
import { Signal, effect, inject, signal } from '@angular/core';
import { OfflineService } from '../../core/offline/offline.service';
import { FFMPEG_WORKER_FOLDER, ffmpegBaseUrl } from './ffmpeg-assets';

/**
 * True while offline when ffmpeg itself is not saved. The offline page counts every large engine, which would be wrong for someone who only used
 * the video or audio tool. Call it where `inject()` works.
 */
export function ffmpegMissing(): Signal<boolean> {
  const offline = inject(OfflineService);
  const win = inject(DOCUMENT).defaultView;
  const missing = signal(false);
  const saved = async (): Promise<boolean> => {
    try {
      const files = [`${FFMPEG_WORKER_FOLDER}/worker.js`, 'ffmpeg-core.js', 'ffmpeg-core.wasm'].map((f) => ffmpegBaseUrl() + f);
      return (await Promise.all(files.map((f) => win!.caches.match(f)))).every(Boolean);
    } catch {
      return false;
    }
  };
  effect(() => {
    if (offline.online()) missing.set(false);
    else void saved().then((ok) => missing.set(!ok && !offline.online()));
  });
  return missing.asReadonly();
}
