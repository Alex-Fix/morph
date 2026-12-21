import { crc32 } from '../../core/files/zip';
import { ArchiveError, ERR, Limits } from './archive-model';
import { inflate } from './inflate';

export interface ZipRecord {
  rawName: Uint8Array;
  /** The name decoded as UTF-8 (flag bit 11) or CP437. */
  name: string;
  flags: number;
  method: number;
  crc: number;
  packed: number;
  size: number;
  local: number;
  /** Unix mode bits when the archive was made on Unix, else 0. */
  mode: number;
  dir: boolean;
}

// CP437 characters for bytes 0x80-0xff (names without the UTF-8 flag are CP437 by the ZIP specification).
const CP437_HIGH =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';

/** Decodes an entry name: UTF-8 when flag bit 11 is set, else CP437. */
export function decodeZipName(raw: Uint8Array, flags: number): string {
  if (flags & 0x800) return new TextDecoder().decode(raw);
  let s = '';
  for (const c of raw) s += c < 0x80 ? String.fromCharCode(c) : CP437_HIGH[c - 0x80];
  return s;
}

const SIG_EOCD = 0x06054b50;
const SIG_CD = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const SIG_ZIP64_LOC = 0x07064b50;

/**
 * Reads the central directory. Rejects ZIP64 and multi-part archives, truncated data, and archives whose declared sizes or
 * entry count are over the limits, or whose entries overlap (the trick behind "zip quines" and overlapping-entry bombs).
 */
export function readZipDirectory(b: Uint8Array, limits: Limits): ZipRecord[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22, min = Math.max(0, b.length - 22 - 65535); i >= min; i--) {
    if (v.getUint32(i, true) === SIG_EOCD && i + 22 + v.getUint16(i + 20, true) <= b.length) { eocd = i; break; }
  }
  if (eocd < 0) throw new ArchiveError(ERR.corrupt, 'corrupt');
  if (eocd >= 20 && v.getUint32(eocd - 20, true) === SIG_ZIP64_LOC) throw new ArchiveError(ERR.zip64, 'unsupported');
  const disk = v.getUint16(eocd + 4, true);
  const cdDisk = v.getUint16(eocd + 6, true);
  const count = v.getUint16(eocd + 10, true);
  const cdSize = v.getUint32(eocd + 12, true);
  const cdOffset = v.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ArchiveError(ERR.zip64, 'unsupported');
  if (disk !== 0 || cdDisk !== 0) throw new ArchiveError(ERR.corrupt, 'corrupt');
  if (count > limits.maxEntries) throw new ArchiveError(ERR.tooMany, 'too_big');
  if (cdOffset + cdSize > eocd) throw new ArchiveError(ERR.corrupt, 'corrupt');

  const out: ZipRecord[] = [];
  let p = cdOffset;
  let total = 0;
  let packedTotal = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > eocd || v.getUint32(p, true) !== SIG_CD) throw new ArchiveError(ERR.corrupt, 'corrupt');
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const end = p + 46 + nameLen + extraLen + commentLen;
    if (end > eocd) throw new ArchiveError(ERR.corrupt, 'corrupt');
    const packed = v.getUint32(p + 20, true);
    const size = v.getUint32(p + 24, true);
    const local = v.getUint32(p + 42, true);
    if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff || hasZip64Extra(b, p + 46 + nameLen, extraLen)) throw new ArchiveError(ERR.zip64, 'unsupported');
    // An entry above the per-entry limit stays in the list (blocked) and does not count towards the total: it is never unpacked.
    if (size <= limits.maxEntry) total += size;
    packedTotal += packed;
    if (total > limits.maxTotal) throw new ArchiveError(ERR.bomb, 'too_big');
    const rawName = b.subarray(p + 46, p + 46 + nameLen);
    const madeBy = v.getUint16(p + 4, true) >> 8;
    const ext = v.getUint32(p + 38, true);
    const mode = madeBy === 3 ? ext >>> 16 : 0;
    const flags = v.getUint16(p + 8, true);
    const name = decodeZipName(rawName, flags);
    out.push({
      rawName, name, flags, method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), packed, size, local, mode,
      dir: name.endsWith('/') || name.endsWith('\\') || (ext & 0x10) !== 0 || (mode & 0xf000) === 0x4000,
    });
    p = end;
  }
  // Every entry's data lies somewhere in the file, so all packed sizes together cannot exceed it unless entries overlap.
  if (packedTotal > b.length) throw new ArchiveError(ERR.overlap, 'corrupt');
  return out;
}

function hasZip64Extra(b: Uint8Array, at: number, len: number): boolean {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = at; i + 4 <= at + len; ) {
    const id = v.getUint16(i, true);
    const sz = v.getUint16(i + 2, true);
    if (id === 0x0001) return true;
    i += 4 + sz;
  }
  return false;
}

export const isSymlink = (r: ZipRecord): boolean => (r.mode & 0xf000) === 0xa000;
export const isTooBig = (r: ZipRecord, limits: Limits): boolean => r.size > limits.maxEntry;
export const isEncrypted = (r: ZipRecord): boolean => (r.flags & 0x41) !== 0;

/** How many unpacked bytes may still be produced. Shared by every entry of one job so the total is capped. */
export interface Budget { remaining: number }

/** Unpacks one entry, counting the bytes really produced and checking size and CRC. */
export async function readZipEntry(b: Uint8Array, r: ZipRecord, budget: Budget, limits: Limits): Promise<Uint8Array> {
  if (isEncrypted(r)) throw new ArchiveError(ERR.encrypted, 'unsupported');
  if (r.method !== 0 && r.method !== 8) throw new ArchiveError(ERR.method, 'unsupported');
  if (isTooBig(r, limits)) throw new ArchiveError(ERR.entryTooBig, 'too_big');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (r.local + 30 > b.length || v.getUint32(r.local, true) !== SIG_LOCAL) throw new ArchiveError(ERR.corrupt, 'corrupt');
  const start = r.local + 30 + v.getUint16(r.local + 26, true) + v.getUint16(r.local + 28, true);
  if (start + r.packed > b.length) throw new ArchiveError(ERR.corrupt, 'corrupt');
  const packed = b.subarray(start, start + r.packed);
  let data: Uint8Array;
  if (r.method === 0) {
    if (r.packed !== r.size) throw new ArchiveError(ERR.corrupt, 'corrupt');
    if (r.size > budget.remaining) throw new ArchiveError(ERR.bomb, 'too_big');
    data = packed;
  } else {
    if (r.size > budget.remaining) throw new ArchiveError(ERR.bomb, 'too_big');
    // The output may not exceed what the entry itself declares: a longer stream is a lie, so stop at once (and allocate once).
    data = r.packed === 0 ? new Uint8Array(0) : await inflate(packed, 'deflate-raw', r.size, ERR.corrupt, limits, true);
  }
  if (data.length !== r.size) throw new ArchiveError(ERR.corrupt, 'corrupt');
  if (crc32(data) !== r.crc) throw new ArchiveError(ERR.badCrc, 'corrupt');
  budget.remaining -= data.length;
  return data;
}
