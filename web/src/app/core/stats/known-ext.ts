import type { StatsEvent } from './stats-event';

/**
 * The only extensions statistics may carry. What follows the last dot of a file name can be part of the name
 * ("Letter to Mr.Smith"), so anything that is not listed here is replaced by a fixed word.
 * Leave out extensions that are also ordinary words or names.
 */
export const IMAGE_EXT: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'jfif', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'svg', 'ico', 'jxl']);

/** Words that stand for "no file", "several files" or "some other kind". */
const FIXED = ['none', 'other', 'unknown', 'many', 'img', 'bin'];

const KNOWN: ReadonlySet<string> = new Set([
  ...FIXED,
  ...IMAGE_EXT,
  // audio and video
  'mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'wma', 'aif', 'aiff', 'amr', 'mka',
  'mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', 'ogv', 'mpg', 'mpeg', 'wmv', 'flv', '3gp', 'mts', 'm2ts',
  // music notes
  'mid', 'musicxml',
  // text, data and code
  'txt', 'md', 'markdown', 'json', 'yaml', 'yml', 'toml', 'xml', 'csv', 'tsv', 'html', 'htm', 'css', 'sql', 'log', 'js', 'ts', 'py', 'cs',
  'srt', 'vtt', 'ass', 'ssa',
  // documents and databases
  'pdf', 'doc', 'docx', 'odt', 'rtf', 'xls', 'xlsx', 'xlsm', 'ods', 'ppt', 'pptx', 'epub', 'db', 'db3', 'sqlite', 'sqlite3',
  // archives and programs
  'zip', 'tar', 'tgz', 'gz', 'bz2', 'xz', '7z', 'rar', 'zst', 'exe', 'msi', 'dmg', 'iso', 'apk', 'deb', 'rpm', 'jar',
]);

/** `ext` when it is a known extension, otherwise `fallback`. */
export const knownExt = (ext: string, fallback = 'other'): string => (KNOWN.has(ext) ? ext : fallback);

const rawExt = (fileName: string): string | null => {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? null : fileName.slice(dot + 1).trim().toLowerCase();
};

/** The known extension of a file name; 'none' without a dot, 'other' for anything else. The name itself is discarded. */
export function extensionOf(fileName: string): string {
  const ext = rawExt(fileName);
  return ext === null ? 'none' : knownExt(ext);
}

/** The same for a picture: a known image extension or 'img'. */
export function imageExtensionOf(fileName: string): string {
  const ext = rawExt(fileName);
  return ext !== null && IMAGE_EXT.has(ext) ? ext : 'img';
}

/**
 * The last check before an event is queued or sent, whatever the tool reported. It also cleans events that an older
 * version left in the outbox. Audio and video put the input extension in the converter too ("mov-to-mp4").
 */
export function guardExtensions<T extends Pick<StatsEvent, 'tool' | 'converter' | 'inputExt'>>(e: T): T {
  const converter = e.tool === 'audio' || e.tool === 'video'
    ? e.converter.replace(/^(.*)-to-/, (_, ext: string) => `${knownExt(ext, 'unknown')}-to-`)
    : e.converter;
  return { ...e, converter, inputExt: knownExt(e.inputExt) };
}
