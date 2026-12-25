import { FFmpeg } from '@ffmpeg/ffmpeg';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { FFMPEG_WORKER_FOLDER } from './ffmpeg-assets';

/** Starts ffmpeg.wasm (single-thread core) from our own assets. `coreBaseUrl` is the versioned folder, `failMessage` what the person reads when it cannot start. */
export async function loadFfmpeg(ffmpeg: Pick<FFmpeg, 'load'>, coreBaseUrl: string, failMessage: string): Promise<void> {
  const base = coreBaseUrl.endsWith('/') ? coreBaseUrl : `${coreBaseUrl}/`;
  try {
    // ffmpeg's wrapper waits for ever when its own worker cannot start (offline, engine not saved), so those files are asked for first.
    const parts = await Promise.all(['worker', 'const', 'errors'].map((name) => fetch(`${base}${FFMPEG_WORKER_FOLDER}/${name}.js`)));
    if (parts.some((r) => !r.ok)) throw new Error('missing');
    await ffmpeg.load({ classWorkerURL: `${base}${FFMPEG_WORKER_FOLDER}/worker.js`, coreURL: `${base}ffmpeg-core.js`, wasmURL: `${base}ffmpeg-core.wasm` });
  } catch {
    throw new ToolError(failMessage, 'load_failed');
  }
}
