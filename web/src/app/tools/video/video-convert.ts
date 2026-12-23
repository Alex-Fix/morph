import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { loadFfmpeg } from '../../shared/ffmpeg/ffmpeg-load';
import { buildArgs, inputFileName, mimeOf, outputFileName, VideoJob, VideoResult } from './video-format';

export type VideoEngine = Pick<FFmpeg, 'on' | 'load' | 'writeFile' | 'exec' | 'readFile' | 'terminate'>;

/** Runs ffmpeg.wasm (single-thread core, served from our own assets). Loaded on first use only. */
export async function convertVideo(job: VideoJob, progress: (fraction: number) => void, ffmpeg: VideoEngine = new FFmpeg()): Promise<VideoResult> {
  ffmpeg.on('progress', ({ progress: p }) => progress(Math.min(1, Math.max(0, p))));
  const input = inputFileName(job.inputExt);
  const output = outputFileName(job.to);
  try {
    await loadFfmpeg(ffmpeg, job.coreBaseUrl, 'Could not load the video engine.');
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
