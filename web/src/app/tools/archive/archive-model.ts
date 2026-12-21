/** Shared types, limits and messages of the archive tool. Pure: no Angular, no DOM. */

export type EntryType = 'file' | 'dir' | 'link' | 'other';
export type ArchiveKind = 'zip' | 'tar' | 'tgz' | 'gz';

export interface EntryInfo {
  id: number;
  /** Cleaned path (forward slashes, no "..", no absolute part, no control or bidi characters). Safe to show and to export. */
  path: string;
  type: EntryType;
  /** Size once unpacked. For ZIP this is what the archive says; the real size is counted when the file is unpacked. */
  size: number;
  /** True when the name in the archive had to be cleaned (traversal, absolute path, backslashes, control characters). */
  cleaned: boolean;
  /** Set when the entry cannot be unpacked. The value is one of the ERR messages. */
  blocked?: string;
}

export interface Listing { kind: ArchiveKind; entries: EntryInfo[]; totalSize: number }

export interface Limits {
  /** Largest archive file that is opened. */
  maxInput: number;
  maxEntries: number;
  /** Largest single file once unpacked. */
  maxEntry: number;
  /** Largest sum of all unpacked files (and of an unpacked tar.gz). */
  maxTotal: number;
  /** Compression ratio (unpacked / packed) allowed once more than `ratioFloor` bytes were produced (deflate itself reaches about 1032:1). */
  maxRatio: number;
  ratioFloor: number;
}

const MiB = 1024 * 1024;
export const DEFAULT_LIMITS: Limits = { maxInput: 256 * MiB, maxEntries: 1000, maxEntry: 128 * MiB, maxTotal: 512 * MiB, maxRatio: 2000, ratioFloor: 256 * MiB };

/** User-facing messages. The English text is the i18n key. */
export const ERR = {
  notArchive: 'This file is not a ZIP, TAR, TAR.GZ or GZ archive.',
  tooBig: 'This archive is larger than 256 MB, which is the most this page opens.',
  tooMany: 'This archive has more than 1000 entries, which is more than this page handles.',
  bomb: 'The archive unpacks to far more than it should (over 512 MB or an extreme compression ratio). It was stopped as a precaution.',
  entryTooBig: 'One file in this archive unpacks to more than 128 MB, which is the most this page unpacks.',
  zip64: 'This ZIP uses ZIP64 (very large archives), which is not supported.',
  encrypted: 'This entry is protected with a password, which is not supported.',
  method: 'This entry uses a compression method that is not supported.',
  corrupt: 'The archive is damaged or cut short.',
  badCrc: 'A file does not match its checksum, so the archive is damaged.',
  overlap: 'The entries of this ZIP overlap, which a normal archive never does. It was not opened.',
  notFile: 'Only regular files can be unpacked, not folders or links.',
  empty: 'There is nothing to put in the archive.',
  createTooBig: 'The files are too large for one archive (limit 512 MB) or there are more than 1000.',
  noStreams: 'This browser cannot pack or unpack archives (compression support is missing).',
} as const;

export class ArchiveError extends Error {
  constructor(message: string, readonly kind = 'archive_error') {
    super(message);
    this.name = 'ArchiveError';
  }
}

export interface RawFile { name: string; data: Uint8Array }
