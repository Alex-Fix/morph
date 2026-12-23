import { Trim } from '../../shared/media/media-time';
import { inputExtOf } from './video-format';

/** Pure rules and ffmpeg arguments for cutting a part out of a video. No DOM, no Angular. */

/** The finished part is held in memory about three times; much more than this ends the tab. ffmpeg stops writing here. */
export const MAX_RESULT_BYTES = 600 * 1024 * 1024;

export interface TrimJob {
  blob: Blob;
  /** Lower-case kind of the input, only used to name the file inside the worker and to choose the output. */
  inputExt: string;
  trim: Trim;
  /** Encode again to start at the chosen time. Otherwise the data is copied from the key frame before it. */
  exact: boolean;
  coreBaseUrl: string;
}

export interface TrimResult {
  blob: Blob;
  /** Real length of the result, read from the finished file; null when it could not be read. */
  seconds: number | null;
  /** How much longer a quick cut is than the chosen part; null when the file does not say how long it is. 0 for an exact cut. */
  extraSeconds: number | null;
}

/** The kinds a quick cut can write: the same container as the input. */
const QUICK: Readonly<Record<string, { muxer: string; mime: string }>> = {
  mp4: { muxer: 'mp4', mime: 'video/mp4' },
  // ffmpeg's own "m4v" output is a bare stream without sound, so the container is named.
  m4v: { muxer: 'mp4', mime: 'video/mp4' },
  mov: { muxer: 'mov', mime: 'video/quicktime' },
  webm: { muxer: 'webm', mime: 'video/webm' },
  mkv: { muxer: 'matroska', mime: 'video/x-matroska' },
};
const EXT_OF_MIME: Readonly<Record<string, string>> = { 'video/mp4': 'mp4', 'video/x-m4v': 'm4v', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv' };

export const canQuickCut = (inputExt: string): boolean => Object.hasOwn(QUICK, inputExt);

/** The kind of the input: its extension, or its type when it has no usable extension (some phones share files without one). */
export function trimInputExt(fileName: string, mime: string): string {
  const ext = inputExtOf(fileName);
  const type = mime.trim().toLowerCase();
  return ext === 'unknown' && Object.hasOwn(EXT_OF_MIME, type) ? EXT_OF_MIME[type] : ext;
}

export const isGif = (fileName: string, mime: string): boolean => mime.trim().toLowerCase() === 'image/gif' || inputExtOf(fileName) === 'gif';

/** Extension of the result: a quick cut keeps the kind, an exact cut gives MP4, and WebM stays WebM. */
export const trimOutputExt = (inputExt: string, exact: boolean): string => (canQuickCut(inputExt) && (!exact || inputExt === 'webm') ? inputExt : 'mp4');
export const trimMime = (outputExt: string): string => QUICK[outputExt]?.mime ?? 'video/mp4';

/** Suggested download name. Used on this device only. */
export function trimmedName(inputName: string, outputExt: string): string {
  const dot = inputName.lastIndexOf('.');
  return `${(dot > 0 ? inputName.slice(0, dot) : inputName).trim() || 'video'}-trimmed.${outputExt}`;
}

export const TRIM_DIR = '/in';
/** Fixed names in ffmpeg's file system, so the person's file name never reaches ffmpeg. */
export const trimInputName = (inputExt: string): string => `input.${/^[a-z0-9]{1,5}$/.test(inputExt) ? inputExt : 'bin'}`;
export const trimOutputName = (job: Pick<TrimJob, 'inputExt' | 'exact'>): string => `output.${trimOutputExt(job.inputExt, job.exact)}`;

const seconds = (n: number) => n.toFixed(3);

/** Full ffmpeg arguments. Only numbers and fixed words are used, never user text. */
export function buildTrimArgs(job: Pick<TrimJob, 'inputExt' | 'trim' | 'exact'>, firstSoundOnly = false): string[] {
  const { start, end } = job.trim;
  const from = start ?? 0;
  const ext = trimOutputExt(job.inputExt, job.exact);
  const args: string[] = [];
  // Before -i: ffmpeg jumps to the key frame before the start. An exact cut then drops the frames up to the start itself.
  if (from > 0) args.push('-ss', seconds(from));
  if (end !== null) args.push('-t', seconds(end - from));
  // V: a real video track, not a cover picture. Subtitle and data tracks stay out.
  args.push('-i', `${TRIM_DIR}/${trimInputName(job.inputExt)}`, '-map', '0:V:0', '-map', firstSoundOnly ? '0:a:0?' : '0:a?');
  if (!job.exact) {
    // make_zero is a privacy rule, not a detail: without it an MP4 keeps the frames between the key frame and the start
    // in the file and only hides them from the player. With it they are in view, and the page can say so.
    args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
  } else if (ext === 'webm') {
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libvpx', '-pix_fmt', 'yuv420p', '-b:v', '4M', '-crf', '10', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libvorbis', '-b:a', '128k');
  } else {
    // a53cc 0: x264 would otherwise carry captions hidden in the old stream over into the new one.
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-a53cc', '0', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k');
  }
  // Phone videos carry the location, the phone model and the date.
  args.push('-map_metadata', '-1', '-map_chapters', '-1');
  if (ext !== 'webm' && ext !== 'mkv') args.push('-movflags', '+faststart');
  args.push('-fs', String(MAX_RESULT_BYTES), '-f', QUICK[ext].muxer, trimOutputName(job));
  return args;
}

/** What ffprobe should print about the result: one line for the video track, one for the length. */
export const PROBE_FILE = 'probe.csv';
export const buildProbeArgs = (output: string): string[] => ['-v', 'error', '-select_streams', 'V:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'csv', output, '-o', PROBE_FILE];

export function readProbe(csv: string): { hasVideo: boolean; seconds: number | null } {
  const n = Number(/^format,(\d+(?:\.\d+)?)/m.exec(csv)?.[1] ?? NaN);
  return { hasVideo: /^stream,video/m.test(csv), seconds: Number.isFinite(n) && n > 0 ? n : null };
}

/** What ffmpeg's log says about the input. Fed line by line; everything after "Output #" is about the result. */
export class InputLog {
  duration: number | null = null;
  hasVideo = false;
  soundTracks = 0;
  private done = false;

  read(line: string): void {
    if (/^Output #/.test(line)) this.done = true;
    if (this.done) return;
    const m = this.duration === null ? /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line) : null;
    if (m) this.duration = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    if (/Stream #0:\d+.*: Video:/.test(line) && !line.includes('(attached pic)')) this.hasVideo = true;
    if (/Stream #0:\d+.*: Audio:/.test(line)) this.soundTracks++;
  }
}

/** Length of the chosen part, or null when the end of the file is not known. */
export function chosenSeconds(trim: Trim, duration: number | null): number | null {
  const end = trim.end === null ? duration : duration === null ? trim.end : Math.min(trim.end, duration);
  return end === null ? null : Math.max(0, end - (trim.start ?? 0));
}

/** "Start here" rounds up and "End here" rounds down, so the frame before or after never slips in. */
export const hereAsStart = (t: number): number => Math.max(0, Math.ceil(t * 10 - 1e-6) / 10);
export const hereAsEnd = (t: number): number => Math.floor(t * 10 + 1e-6) / 10;
