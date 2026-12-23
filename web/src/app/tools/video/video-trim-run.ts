import { FFmpeg, type FFFSType } from '@ffmpeg/ffmpeg';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { loadFfmpeg } from '../../shared/ffmpeg/ffmpeg-load';
import { InputLog, MAX_RESULT_BYTES, PROBE_FILE, TRIM_DIR, TrimJob, TrimResult, buildProbeArgs, buildTrimArgs, canQuickCut, chosenSeconds, readProbe, trimInputName, trimMime, trimOutputExt, trimOutputName } from './video-trim';

export type TrimEngine = Pick<FFmpeg, 'on' | 'createDir' | 'mount' | 'exec' | 'ffprobe' | 'readFile'>;

const unreadable = () => new ToolError('This video could not be trimmed. It may be damaged or of a kind that is not supported.', 'trim_failed');
const failed = (job: TrimJob) =>
  !job.exact
    ? new ToolError('The quick cut does not work for this video.', 'quick_failed')
    : canQuickCut(job.inputExt)
      ? new ToolError('The exact cut cannot read this kind of video. Try it without "Exact cut".', 'exact_failed')
      : unreadable();
const tooLarge = () => new ToolError('This part is too large to make in the browser. Choose a shorter part.', 'too_large');

/** Loads the engine, cuts, and always ends ffmpeg's own worker. */
export async function trimVideo(job: TrimJob, progress: (fraction: number) => void): Promise<TrimResult> {
  const ffmpeg = new FFmpeg();
  try {
    await loadFfmpeg(ffmpeg, job.coreBaseUrl, 'Could not load the video engine.');
    return await runTrim(ffmpeg, job, progress);
  } finally {
    ffmpeg.terminate();
  }
}

export async function runTrim(ffmpeg: TrimEngine, job: TrimJob, progress: (fraction: number) => void): Promise<TrimResult> {
  let log = new InputLog();
  ffmpeg.on('log', ({ message }) => log.read(message));
  // ffmpeg measures its progress against the whole file, so the time written is used instead (in microseconds).
  ffmpeg.on('progress', ({ time }) => {
    const total = chosenSeconds(job.trim, log.duration);
    if (total && time > 0) progress(Math.min(1, time / 1e6 / total));
  });
  const output = trimOutputName(job);
  try {
    // Mounted, not copied: ffmpeg reads the parts it needs from the file.
    await ffmpeg.createDir(TRIM_DIR);
    await ffmpeg.mount('WORKERFS' as FFFSType, { blobs: [{ name: trimInputName(job.inputExt), data: job.blob }] }, TRIM_DIR);
    let code = await ffmpeg.exec(buildTrimArgs(job));
    // Checked first: these also make ffmpeg fail, and they are the real cause.
    if (job.trim.start !== null && log.duration !== null && job.trim.start >= log.duration) throw new ToolError('The start is after the end of the file.', 'trim_outside');
    if (!log.hasVideo) throw log.duration === null ? unreadable() : new ToolError('There is no video in this file.', 'no_video');
    if (code !== 0 && log.soundTracks > 1) {
      // New iPhones add a second sound track that ffmpeg does not know.
      log = new InputLog();
      code = await ffmpeg.exec(buildTrimArgs(job, true));
    }
    if (code !== 0) throw failed(job);

    await ffmpeg.ffprobe(buildProbeArgs(output));
    const made = readProbe(String(await ffmpeg.readFile(PROBE_FILE, 'utf8')));
    if (!made.hasVideo) throw failed(job);
    const data = await ffmpeg.readFile(output);
    if (typeof data === 'string' || data.length === 0) throw failed(job);
    if (data.length >= MAX_RESULT_BYTES) throw tooLarge();
    // Without a stored length (a browser recording) the typed end may lie past the end of the file, so nothing can be said about it.
    const wanted = log.duration === null ? null : chosenSeconds(job.trim, log.duration);
    return {
      blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: trimMime(trimOutputExt(job.inputExt, job.exact)) }),
      seconds: made.seconds,
      extraSeconds: job.exact ? 0 : made.seconds !== null && wanted !== null ? Math.max(0, made.seconds - wanted) : null,
    };
  } catch (e) {
    if (e instanceof ToolError) throw e;
    // ffmpeg.wasm throws plain strings or RuntimeErrors, for example when the memory runs out.
    throw new ToolError('This video could not be trimmed. The part may be too large for this device.', 'trim_failed');
  }
}
