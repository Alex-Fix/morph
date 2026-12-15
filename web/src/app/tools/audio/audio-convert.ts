import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { AudioJob, AudioResult, buildArgs, copyMimeOf, inputFileName, mimeOf, outputFileName, resultExt } from './audio-format';

/** Runs ffmpeg.wasm (the same single-thread core as the video tool). Loaded on first use only. */
export async function convertAudio(job: AudioJob, progress: (fraction: number) => void): Promise<AudioResult> {
  const ffmpeg = new FFmpeg();
  let duration: number | null = null;
  let hasAudio = false;
  ffmpeg.on('log', ({ message }) => {
    if (/Stream #\S+.*: Audio:/.test(message)) hasAudio = true;
    const m = duration === null ? /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message) : null;
    if (m) duration = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  });
  ffmpeg.on('progress', ({ progress: p }) => progress(Math.min(1, Math.max(0, p))));
  const base = job.coreBaseUrl.endsWith('/') ? job.coreBaseUrl : `${job.coreBaseUrl}/`;
  try {
    await ffmpeg.load({ classWorkerURL: `${base}worker/worker.js`, coreURL: `${base}ffmpeg-core.js`, wasmURL: `${base}ffmpeg-core.wasm` });
  } catch {
    throw new ToolError('Could not load the audio engine.', 'load_failed');
  }
  const output = outputFileName(job);
  const copyFailed = () => new ToolError("This file's sound cannot be copied without re-encoding. Choose a format below.", 'copy_failed');
  try {
    await ffmpeg.writeFile(inputFileName(job.inputExt), await fetchFile(job.blob));
    const code = await ffmpeg.exec(buildArgs(job));
    const start = job.trim.start;
    // Checked first: a start past the end also makes ffmpeg fail, and that is the real cause.
    if (start !== null && duration !== null && start >= duration) {
      throw new ToolError(`The start time is after the end of the file (${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')} long).`, 'trim_outside');
    }
    if (code !== 0) throw job.copy && hasAudio ? copyFailed() : new ToolError('This file could not be converted. It may have no sound, or use an unsupported codec.', 'convert_failed');
    const data = await ffmpeg.readFile(output).catch(() => null);
    if (data === null || typeof data === 'string' || data.length === 0) throw new ToolError('Nothing came out. Check that the file has sound and that the trim times are inside it.', 'empty_output');
    return { blob: new Blob([data.slice().buffer], { type: job.copy ? copyMimeOf(resultExt(job)) : mimeOf(job.to) }) };
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError('This file could not be converted. It may be too large or use an unsupported codec.', 'convert_failed');
  } finally {
    ffmpeg.terminate();
  }
}
