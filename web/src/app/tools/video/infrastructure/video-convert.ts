import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { buildArgs, inputFileName, mimeOf, outputFileName, VideoJob, VideoResult } from '../domain/video-format';

/** Runs ffmpeg.wasm (single-thread core, served from our own assets). Loaded on first use only. */
export async function convertVideo(job: VideoJob, progress: (fraction: number) => void): Promise<VideoResult> {
  const ffmpeg = new FFmpeg();
  ffmpeg.on('progress', ({ progress: p }) => progress(Math.min(1, Math.max(0, p))));
  const base = job.coreBaseUrl.endsWith('/') ? job.coreBaseUrl : `${job.coreBaseUrl}/`;
  try {
    await ffmpeg.load({ classWorkerURL: `${base}worker/worker.js`, coreURL: `${base}ffmpeg-core.js`, wasmURL: `${base}ffmpeg-core.wasm` });
  } catch {
    throw new ToolError('Could not load the video engine.', 'load_failed');
  }
  const input = inputFileName(job.inputExt);
  const output = outputFileName(job.to);
  try {
    await ffmpeg.writeFile(input, await fetchFile(job.blob));
    const code = await ffmpeg.exec(buildArgs(job.inputExt, job.to));
    if (code !== 0) throw new ToolError('This video could not be converted.', 'convert_failed');
    const data = await ffmpeg.readFile(output);
    if (typeof data === 'string') throw new ToolError('This video could not be converted.', 'convert_failed');
    return { blob: new Blob([data.slice().buffer], { type: mimeOf(job.to) }) };
  } catch (e) {
    if (e instanceof ToolError) throw e;
    // ffmpeg.wasm throws plain strings or RuntimeErrors (for example out of memory on big files).
    throw new ToolError('This video could not be converted. It may be too large or use an unsupported codec.', 'convert_failed');
  } finally {
    ffmpeg.terminate();
  }
}
