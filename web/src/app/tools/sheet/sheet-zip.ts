import { crc32 } from '../../core/files/zip';
import { ERR, Limits, SheetError } from './sheet-model';

/**
 * A small, defensive ZIP reader for spreadsheet files (.xlsx, .xlsm and .ods are ZIP files). It reads only the parts it is asked
 * for. Everything about the file is untrusted: sizes in the headers are checked, but the bytes the decompressor really produces are
 * what is counted, and the output stops at the part's own declared size.
 */

interface Entry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  packed: number;
  size: number;
  local: number;
}

const SIG_EOCD = 0x06054b50;
const SIG_CD = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const SIG_ZIP64_LOC = 0x07064b50;

const fail = (m: string, kind = 'corrupt') => new SheetError(m, kind);

export class SheetZip {
  private readonly entries = new Map<string, Entry>();
  /** Unpacked bytes handed out so far (all parts of one file share this budget). */
  private used = 0;

  constructor(private readonly b: Uint8Array, private readonly limits: Limits) {
    this.readDirectory();
  }

  private readDirectory(): void {
    const { b, limits } = this;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let eocd = -1;
    for (let i = b.length - 22, min = Math.max(0, b.length - 22 - 65535); i >= min; i--) {
      if (v.getUint32(i, true) === SIG_EOCD && i + 22 + v.getUint16(i + 20, true) <= b.length) { eocd = i; break; }
    }
    if (eocd < 0) throw fail(ERR.corrupt);
    if (eocd >= 20 && v.getUint32(eocd - 20, true) === SIG_ZIP64_LOC) throw fail(ERR.zip64, 'unsupported');
    const count = v.getUint16(eocd + 10, true);
    const cdSize = v.getUint32(eocd + 12, true);
    const cdOffset = v.getUint32(eocd + 16, true);
    if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw fail(ERR.zip64, 'unsupported');
    if (v.getUint16(eocd + 4, true) !== 0 || v.getUint16(eocd + 6, true) !== 0) throw fail(ERR.corrupt);
    if (count > limits.maxEntries) throw fail(ERR.tooMany, 'too_big');
    if (cdOffset + cdSize > eocd) throw fail(ERR.corrupt);
    let p = cdOffset;
    let packedTotal = 0;
    for (let n = 0; n < count; n++) {
      if (p + 46 > eocd || v.getUint32(p, true) !== SIG_CD) throw fail(ERR.corrupt);
      const nameLen = v.getUint16(p + 28, true);
      const end = p + 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (end > eocd) throw fail(ERR.corrupt);
      const packed = v.getUint32(p + 20, true);
      const size = v.getUint32(p + 24, true);
      const local = v.getUint32(p + 42, true);
      if (packed === 0xffffffff || size === 0xffffffff || local === 0xffffffff) throw fail(ERR.zip64, 'unsupported');
      packedTotal += packed;
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/');
      const key = name.toLowerCase();
      // Two entries with the same name: the file is ambiguous (a known trick), so it is refused.
      if (this.entries.has(key)) throw fail(ERR.corrupt);
      this.entries.set(key, { name, flags: v.getUint16(p + 8, true), method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), packed, size, local });
      p = end;
    }
    // All packed data lies somewhere in the file, so their sum cannot exceed it unless entries overlap.
    if (packedTotal > b.length) throw fail(ERR.overlap);
  }

  /** Starts a new job on the same file: the unpacked-bytes budget counts per job, not for as long as the file stays open. */
  resetBudget(): void {
    this.used = 0;
  }

  has(name: string): boolean {
    return this.entries.has(name.toLowerCase());
  }

  /** Names of all parts (as written in the file). */
  names(): string[] {
    return [...this.entries.values()].map((e) => e.name);
  }

  /** Unpacks one part. Returns null when there is no such part. `maxBytes` caps this part (it never exceeds the global limits). */
  async read(name: string, maxBytes = this.limits.maxPart): Promise<Uint8Array | null> {
    const e = this.entries.get(name.toLowerCase());
    if (!e) return null;
    const { b, limits } = this;
    if (e.flags & 0x41) throw fail(ERR.encrypted, 'unsupported');
    if (e.method !== 0 && e.method !== 8) throw fail(ERR.method, 'unsupported');
    if (e.size > Math.min(maxBytes, limits.maxPart) || this.used + e.size > limits.maxTotal) throw fail(ERR.bomb, 'too_big');
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (e.local + 30 > b.length || v.getUint32(e.local, true) !== SIG_LOCAL) throw fail(ERR.corrupt);
    const start = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true);
    if (start + e.packed > b.length) throw fail(ERR.corrupt);
    const packed = b.subarray(start, start + e.packed);
    let data: Uint8Array;
    if (e.method === 0) {
      if (e.packed !== e.size) throw fail(ERR.corrupt);
      data = packed;
    } else {
      data = e.packed === 0 ? new Uint8Array(0) : await inflateRaw(packed, e.size, limits);
    }
    if (data.length !== e.size) throw fail(ERR.corrupt);
    if (crc32(data) !== e.crc) throw fail(ERR.badCrc);
    this.used += data.length;
    return data;
  }
}

/** Inflates raw deflate data. The output is counted as it is produced and may not pass `declared` bytes (allocated once). */
export async function inflateRaw(data: Uint8Array, declared: number, limits: Limits): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw fail(ERR.noStreams, 'unsupported');
  const src = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(data); c.close(); } });
  const reader = src.pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>).getReader();
  const out = new Uint8Array(declared);
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > declared) throw fail(ERR.corrupt);
      if (total > limits.ratioFloor && total > limits.maxRatio * Math.max(1, data.length)) throw fail(ERR.bomb, 'too_big');
      out.set(value, total - value.byteLength);
    }
  } catch (e) {
    reader.cancel().catch(() => undefined);
    if (e instanceof SheetError) throw e;
    throw fail(ERR.corrupt);
  }
  return total === declared ? out : out.subarray(0, total);
}

/** Raw deflate (used by tests to build files with compressed parts). */
export async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const src = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(data); c.close(); } });
  const reader = src.pipeThrough(new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
