import { ArchiveError, EntryType, ERR, Limits } from './archive-model';

export interface TarRecord { path: string; type: EntryType; size: number; offset: number }

const dec = new TextDecoder();

function cstr(b: Uint8Array, at: number, len: number): string {
  let end = at;
  while (end < at + len && b[end] !== 0) end++;
  return dec.decode(b.subarray(at, end));
}

function octal(b: Uint8Array, at: number, len: number): number {
  if (b[at] & 0x80) {
    // base-256 (GNU) for numbers that do not fit the octal field
    let n = b[at] & 0x7f;
    for (let i = 1; i < len; i++) {
      n = n * 256 + b[at + i];
      if (n > Number.MAX_SAFE_INTEGER / 256) throw new ArchiveError(ERR.corrupt, 'corrupt');
    }
    return n;
  }
  const s = cstr(b, at, len).trim();
  if (s === '') return 0;
  if (!/^[0-7]+$/.test(s)) throw new ArchiveError(ERR.corrupt, 'corrupt');
  return parseInt(s, 8);
}

function checksumOk(b: Uint8Array, at: number): boolean {
  let sum = 0;
  let signed = 0; // some old tars summed signed chars
  for (let i = 0; i < 512; i++) {
    const c = i >= 148 && i < 156 ? 32 : b[at + i];
    sum += c;
    signed += (c << 24) >> 24;
  }
  const s = cstr(b, at + 148, 8).trim();
  if (!/^[0-7]+$/.test(s)) return false;
  const want = parseInt(s, 8);
  return want === sum || want === signed;
}

/** True when the first block is a valid tar header, or the data is an empty tar (two zero blocks). */
export function looksLikeTar(b: Uint8Array): boolean {
  if (b.length >= 1024 && b.subarray(0, 1024).every((x) => x === 0)) return true;
  return b.length >= 512 && checksumOk(b, 0) && !b.subarray(0, 512).every((x) => x === 0);
}

function parsePax(data: Uint8Array): Map<string, string> {
  const out = new Map<string, string>();
  let p = 0;
  while (p < data.length) {
    let sp = p;
    while (sp < data.length && data[sp] !== 0x20) sp++;
    const len = parseInt(dec.decode(data.subarray(p, sp)), 10);
    if (!Number.isFinite(len) || len < 4 || p + len > data.length) break;
    const rec = dec.decode(data.subarray(sp + 1, p + len - 1));
    const eq = rec.indexOf('=');
    if (eq > 0) out.set(rec.slice(0, eq), rec.slice(eq + 1));
    p += len;
  }
  return out;
}

/** Lists a tar (already unpacked). Links are reported as links; nothing in here can be written anywhere. */
export function readTar(b: Uint8Array, limits: Limits): TarRecord[] {
  const out: TarRecord[] = [];
  let pos = 0;
  let longName: string | null = null;
  let pax: Map<string, string> | null = null;
  let first = true;
  while (pos + 512 <= b.length) {
    if (b.subarray(pos, pos + 512).every((x) => x === 0)) break;
    if (!checksumOk(b, pos)) throw new ArchiveError(first ? ERR.notArchive : ERR.corrupt, first ? 'unsupported' : 'corrupt');
    first = false;
    const flag = String.fromCharCode(b[pos + 156] || 0x30);
    let size = octal(b, pos + 124, 12);
    const data = pos + 512;
    const next = data + Math.ceil(size / 512) * 512;
    if (data + size > b.length) throw new ArchiveError(ERR.corrupt, 'corrupt');
    if (flag === 'x' || flag === 'g' || flag === 'L' || flag === 'K') {
      if (size > 1024 * 1024) throw new ArchiveError(ERR.corrupt, 'corrupt');
      const body = b.subarray(data, data + size);
      if (flag === 'x') pax = parsePax(body);
      else if (flag === 'L') longName = cstr(body, 0, body.length);
      pos = next;
      continue;
    }
    let name = cstr(b, pos, 100);
    if (cstr(b, pos + 257, 5) === 'ustar') {
      const prefix = cstr(b, pos + 345, 155);
      if (prefix) name = `${prefix}/${name}`;
    }
    if (longName !== null) name = longName;
    const paxPath = pax?.get('path');
    if (paxPath) name = paxPath;
    const paxSize = pax?.get('size');
    if (paxSize && /^\d+$/.test(paxSize)) size = Number(paxSize);
    longName = null;
    pax = null;
    if (data + size > b.length) throw new ArchiveError(ERR.corrupt, 'corrupt');
    const type: EntryType = flag === '5' || ((flag === '0' || flag === '7') && name.endsWith('/')) ? 'dir' : flag === '0' || flag === '7' ? 'file' : flag === '2' || flag === '1' ? 'link' : 'other';
    out.push({ path: name, type, size: type === 'file' ? size : 0, offset: data });
    if (out.length > limits.maxEntries) throw new ArchiveError(ERR.tooMany, 'too_big');
    pos = data + Math.ceil(size / 512) * 512;
  }
  return out;
}
