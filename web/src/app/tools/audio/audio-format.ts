export type AudioFormat = 'mp3' | 'm4a' | 'ogg' | 'flac' | 'wav';
export const AUDIO_FORMATS: readonly AudioFormat[] = ['mp3', 'm4a', 'ogg', 'flac', 'wav'];
export const BITRATES = [96, 128, 192, 256, 320] as const;
export type Bitrate = (typeof BITRATES)[number];
const VORBIS_QUALITY: Record<Bitrate, number> = { 96: 3, 128: 4, 192: 6, 256: 8, 320: 10 };

const MIME: Record<AudioFormat, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
const LABEL: Record<AudioFormat, string> = { mp3: 'MP3', m4a: 'M4A (AAC)', ogg: 'OGG (Vorbis)', flac: 'FLAC (lossless)', wav: 'WAV (uncompressed)' };

export const mimeOf = (f: AudioFormat) => MIME[f];
export const labelOf = (f: AudioFormat) => LABEL[f];
export const extOf = (f: AudioFormat): string => f;
export const hasBitrate = (f: AudioFormat) => f === 'mp3' || f === 'm4a' || f === 'ogg';

export class AudioError extends Error {}

export interface Trim { start: number | null; end: number | null }

export interface AudioJob {
  blob: Blob;
  inputExt: string;
  to: AudioFormat;
  bitrate: Bitrate;
  trim: Trim;
  /** Cut without re-encoding: the sound is copied as it is into the original kind of file. */
  copy: boolean;
  coreBaseUrl: string;
}

export interface AudioResult { blob: Blob }

/** "90", "1:30", "01:02:03.5" to seconds. Empty means not set. */
export function parseTime(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) throw new AudioError(`"${t}" is not a time. Use seconds (90) or minutes:seconds (1:30).`);
  const n = parts.map(Number).reduce((acc, p) => acc * 60 + p, 0);
  if (!Number.isFinite(n) || n > 24 * 3600) throw new AudioError('That time is too large.');
  return n;
}

export function checkTrim(start: number | null, end: number | null): Trim {
  if (start !== null && end !== null && end <= start) throw new AudioError('The end must be later than the start.');
  return { start, end };
}

export function inputExtOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).trim().toLowerCase() : '';
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'unknown';
}

/** Audio or video files (the sound is taken out of videos). */
export function isMediaFile(mime: string, fileName = ''): boolean {
  const m = mime.trim().toLowerCase();
  if (m.startsWith('audio/') || m.startsWith('video/')) return true;
  // Some systems report generic types (application/ogg, application/octet-stream) for real audio files.
  if (m && !m.startsWith('application/')) return false;
  return ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'wma', 'aiff', 'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', '3gp'].includes(inputExtOf(fileName));
}

export const converterId = (inputExt: string, to: string) => `${inputExt}-to-${to}`;
export const inputFileName = (inputExt: string) => `input.${/^[a-z0-9]{1,5}$/.test(inputExt) ? inputExt : 'bin'}`;

/** Output file extension for a stream copy, or null when the input kind cannot be copied here. */
const COPY_EXT: Readonly<Record<string, string>> = {
  mp3: 'mp3', m4a: 'm4a', ogg: 'ogg', oga: 'oga', opus: 'opus', flac: 'flac', wav: 'wav',
  // Video files: the sound goes into a plain audio file (AAC into m4a, Opus or Vorbis into ogg).
  mp4: 'm4a', mov: 'm4a', m4v: 'm4a', webm: 'ogg', mkv: 'ogg',
};
export const copyExtOf = (inputExt: string): string | null => (Object.hasOwn(COPY_EXT, inputExt) ? COPY_EXT[inputExt] : null);
const COPY_MIME: Readonly<Record<string, string>> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav' };
export const copyMimeOf = (ext: string) => COPY_MIME[ext] ?? 'application/octet-stream';

/** The extension of the file that is made (the original kind when copying). */
export const resultExt = (job: Pick<AudioJob, 'inputExt' | 'to' | 'copy'>): string => (job.copy ? (copyExtOf(job.inputExt) ?? 'bin') : extOf(job.to));
export const outputFileName = (job: Pick<AudioJob, 'inputExt' | 'to' | 'copy'>) => `output.${resultExt(job)}`;

const seconds = (n: number) => n.toFixed(3);

/** Full ffmpeg arguments. Only numbers and fixed words are used, never user text. */
export function buildArgs(job: Pick<AudioJob, 'inputExt' | 'to' | 'bitrate' | 'trim' | 'copy'>): string[] {
  const { start, end } = job.trim;
  if (job.copy) {
    if (copyExtOf(job.inputExt) === null) throw new AudioError('This file cannot be cut without re-encoding.');
    // -ss after -i: ffmpeg reads from the start and drops what is before the cut. Seeking in the container first
    // is quicker but lands early for ogg and is off by seconds for MP3 without an index.
    const copyArgs = ['-i', inputFileName(job.inputExt)];
    if (start !== null && start > 0) copyArgs.push('-ss', seconds(start));
    if (end !== null) copyArgs.push('-t', seconds(end - (start ?? 0)));
    copyArgs.push('-vn', '-c:a', 'copy', '-avoid_negative_ts', 'make_zero', outputFileName(job));
    return copyArgs;
  }
  const args = ['-i', inputFileName(job.inputExt), '-vn'];
  if (start !== null && start > 0) args.push('-ss', seconds(start));
  if (end !== null) args.push('-t', seconds(end - (start ?? 0)));
  const k = `${job.bitrate}k`;
  switch (job.to) {
    case 'mp3': args.push('-c:a', 'libmp3lame', '-b:a', k); break;
    case 'm4a': args.push('-c:a', 'aac', '-b:a', k); break;
    // Quality-based Vorbis works for mono and stereo at every setting; fixed bitrates fail for mono at 256+.
    case 'ogg': args.push('-c:a', 'libvorbis', '-q:a', String(VORBIS_QUALITY[job.bitrate])); break;
    case 'flac': args.push('-c:a', 'flac'); break;
    case 'wav': args.push('-c:a', 'pcm_s16le'); break;
  }
  args.push(outputFileName(job));
  return args;
}

export function outputName(inputName: string, ext: string): string {
  const dot = inputName.lastIndexOf('.');
  const base = (dot > 0 ? inputName.slice(0, dot) : inputName).trim() || 'audio';
  return `${base}.${ext}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
