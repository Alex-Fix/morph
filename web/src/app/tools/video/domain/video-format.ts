/**
 * Versions of @ffmpeg/core and @ffmpeg/ffmpeg (core-lib) served from /ffmpeg/<version>/. The folder name changes with the version, so a browser or
 * service worker can never mix an old cached core with a new worker. Keep in sync with angular.json (assets output)
 * and package.json; `npm run check:assets` (run in CI) verifies all three.
 */
export const FFMPEG_CORE_VERSION = '0.12.10-0.12.15';

export type VideoFormat = 'mp4' | 'webm' | 'gif';

export const VIDEO_FORMATS: readonly VideoFormat[] = ['mp4', 'webm', 'gif'];

const MIME: Record<VideoFormat, string> = { mp4: 'video/mp4', webm: 'video/webm', gif: 'image/gif' };
const LABEL: Record<VideoFormat, string> = { mp4: 'MP4 (H.264/AAC)', webm: 'WebM (VP8/Vorbis)', gif: 'GIF' };

export interface VideoJob {
  blob: Blob;
  /** Lower-case extension of the input, used only to name the temporary file inside the worker. */
  inputExt: string;
  to: VideoFormat;
  /** Absolute URL of the folder that serves the ffmpeg core files. */
  coreBaseUrl: string;
}

export interface VideoResult {
  blob: Blob;
}

export const mimeOf = (f: VideoFormat) => MIME[f];
export const labelOf = (f: VideoFormat) => LABEL[f];
export const extOf = (f: VideoFormat): string => f;

/** Safe, short, lower-case extension from a file name, or "unknown". Never returns anything else. */
export function inputExtOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).trim().toLowerCase() : '';
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'unknown';
}

/** True when the file looks like a video (MIME type first, then extension). */
export function isVideoFile(mime: string, fileName = ''): boolean {
  const m = mime.trim().toLowerCase();
  if (m) return m.startsWith('video/') || m === 'image/gif';
  return ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv', 'mpg', 'mpeg', 'wmv', 'flv', '3gp', 'gif'].includes(inputExtOf(fileName));
}

/** Content-free converter id used in stats, e.g. "mov-to-mp4". */
export const converterId = (inputExt: string, to: VideoFormat) => `${inputExt}-to-${to}`;

/** Names of the files in ffmpeg's in-memory file system. Fixed, so no user text reaches ffmpeg. */
export const inputFileName = (inputExt: string) => `input.${/^[a-z0-9]{1,5}$/.test(inputExt) ? inputExt : 'bin'}`;
export const outputFileName = (to: VideoFormat) => `output.${extOf(to)}`;

/** Full ffmpeg argument list for a conversion. */
export function buildArgs(inputExt: string, to: VideoFormat): string[] {
  const input = ['-i', inputFileName(inputExt)];
  const out = outputFileName(to);
  switch (to) {
    case 'mp4':
      return [
        ...input,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        out,
      ];
    case 'webm': {
      // GIFs can be transparent: keep the alpha plane (VP8 needs auto-alt-ref off for that).
      const alpha = inputExt === 'gif';
      return [
        ...input,
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libvpx', '-pix_fmt', alpha ? 'yuva420p' : 'yuv420p', ...(alpha ? ['-auto-alt-ref', '0'] : []), '-b:v', '1M', '-crf', '10', '-deadline', 'realtime', '-cpu-used', '8',
        '-c:a', 'libvorbis', '-b:a', '96k',
        out,
      ];
    }
    case 'gif':
      return [...input, '-vf', 'fps=12,scale=480:-1:flags=lanczos', '-an', '-loop', '0', out];
  }
}

/** Suggested download name. Shown and used locally only; never sent anywhere. */
export function outputName(inputName: string, to: VideoFormat): string {
  const dot = inputName.lastIndexOf('.');
  const base = (dot > 0 ? inputName.slice(0, dot) : inputName).trim() || 'video';
  return `${base}.${extOf(to)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
