import { buildZip, crc32, uniqueNames, ZipFile } from '../../core/files/zip';
import { ArchiveError, ArchiveKind, DEFAULT_LIMITS, EntryInfo, EntryType, ERR, Limits, Listing, RawFile } from './archive-model';
import { cleanPath, uniquePaths } from './archive-names';
import { deflate, inflate } from './inflate';
import { looksLikeTar, readTar } from './tar-read';
import { buildTar } from './tar-write';
import { Budget, isEncrypted, isSymlink, isTooBig, readZipDirectory, readZipEntry, ZipRecord } from './zip-read';

/** One opened archive: what is in it and how to read one entry. Entries are read lazily, one at a time. */
export interface Opened {
  kind: ArchiveKind;
  entries: EntryInfo[];
  read(id: number, budget: Budget): Promise<Uint8Array>;
}

/** What kind of archive these bytes are, by content and not by file name. */
export function detect(b: Uint8Array): 'zip' | 'gzip' | 'tar' | null {
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && ((b[2] === 3 && b[3] === 4) || (b[2] === 5 && b[3] === 6))) return 'zip';
  if (b.length >= 3 && b[0] === 0x1f && b[1] === 0x8b && b[2] === 8) return 'gzip';
  if (looksLikeTar(b)) return 'tar';
  return null;
}

/** An entry for the list, or null for one that has no name left (the root "./" folder), which is not worth showing. */
function info(id: number, rawPath: string, type: EntryType, size: number, blocked?: string): EntryInfo | null {
  const c = cleanPath(rawPath);
  if (c.empty && type === 'dir') return null;
  return { id, path: c.path, type, size, cleaned: c.cleaned, blocked };
}

const present = (list: (EntryInfo | null)[]): EntryInfo[] => list.filter((e): e is EntryInfo => e !== null);

function openZip(b: Uint8Array, limits: Limits): Opened {
  const recs = readZipDirectory(b, limits);
  const entries = recs.map((r: ZipRecord, i) => {
    const type: EntryType = r.dir ? 'dir' : isSymlink(r) ? 'link' : (r.mode & 0xf000) !== 0 && (r.mode & 0xf000) !== 0x8000 ? 'other' : 'file';
    const blocked = type !== 'file' ? ERR.notFile : isEncrypted(r) ? ERR.encrypted : r.method !== 0 && r.method !== 8 ? ERR.method : isTooBig(r, limits) ? ERR.entryTooBig : undefined;
    return info(i, r.name, type, type === 'file' ? r.size : 0, blocked);
  });
  return { kind: 'zip', entries: present(entries), read: (id, budget) => readZipEntry(b, recs[id], budget, limits) };
}

function openTarBytes(tar: Uint8Array, kind: 'tar' | 'tgz', limits: Limits): Opened {
  const recs = readTar(tar, limits);
  const entries = recs.map((r, i) => info(i, r.path, r.type, r.size, r.type !== 'file' ? ERR.notFile : r.size > limits.maxEntry ? ERR.entryTooBig : undefined));
  return {
    kind,
    entries: present(entries),
    async read(id, budget) {
      const r = recs[id];
      if (r.size > limits.maxEntry) throw new ArchiveError(ERR.entryTooBig, 'too_big');
      if (r.size > budget.remaining) throw new ArchiveError(ERR.bomb, 'too_big');
      budget.remaining -= r.size;
      return tar.slice(r.offset, r.offset + r.size);
    },
  };
}

/** Opens an archive of any supported kind. `fileName` is only used to name the inside of a plain .gz file. */
export async function openArchive(b: Uint8Array, fileName: string, limits: Limits = DEFAULT_LIMITS): Promise<Opened> {
  if (b.length > limits.maxInput) throw new ArchiveError(ERR.tooBig, 'too_big');
  const kind = detect(b);
  if (kind === 'zip') return openZip(b, limits);
  if (kind === 'tar') return openTarBytes(b, 'tar', limits);
  if (kind === 'gzip') {
    const inner = await inflate(b, 'gzip', limits.maxTotal, ERR.bomb, limits);
    if (looksLikeTar(inner)) return openTarBytes(inner, 'tgz', limits);
    if (inner.length > limits.maxEntry) throw new ArchiveError(ERR.entryTooBig, 'too_big');
    const name = fileName.replace(/\.(gz|gzip)$/i, '') || 'file';
    return { kind: 'gz', entries: present([info(0, name, 'file', inner.length)]), read: async () => inner };
  }
  throw new ArchiveError(ERR.notArchive, 'unsupported');
}

export async function listArchive(b: Uint8Array, fileName: string, limits = DEFAULT_LIMITS): Promise<Listing> {
  return listOpened(await openArchive(b, fileName, limits));
}

export function listOpened(o: Opened): Listing {
  return { kind: o.kind, entries: o.entries, totalSize: o.entries.reduce((n, e) => n + e.size, 0) };
}

/** Unpacks one regular file. The result name is the last part of its path, made safe. */
export async function extractEntry(b: Uint8Array, fileName: string, id: number, limits = DEFAULT_LIMITS): Promise<{ path: string; data: Uint8Array }> {
  return extractOpened(await openArchive(b, fileName, limits), id, limits);
}

export async function extractOpened(o: Opened, id: number, limits = DEFAULT_LIMITS): Promise<{ path: string; data: Uint8Array }> {
  const e = o.entries[id];
  if (!e) throw new ArchiveError(ERR.corrupt, 'corrupt');
  if (e.blocked) throw new ArchiveError(e.blocked, 'unsupported');
  return { path: e.path, data: await o.read(id, { remaining: limits.maxEntry }) };
}

/**
 * Unpacks every regular file into a new ZIP (folders and links are skipped). Counts the real total against the limit.
 * Files that cannot be unpacked (password, unknown method, too large) are left out and counted in `skipped`.
 */
export async function extractAll(b: Uint8Array, fileName: string, limits = DEFAULT_LIMITS): Promise<{ zip: Blob; files: number; skipped: number }> {
  return extractAllOpened(await openArchive(b, fileName, limits), limits);
}

export async function extractAllOpened(o: Opened, limits = DEFAULT_LIMITS): Promise<{ zip: Blob; files: number; skipped: number }> {
  const budget: Budget = { remaining: limits.maxTotal };
  const files = o.entries.filter((e) => e.type === 'file');
  const usable = files.filter((e) => !e.blocked);
  if (files.length === 0) throw new ArchiveError(ERR.empty, 'unsupported');
  if (usable.length === 0) throw new ArchiveError(files[0].blocked as string, 'unsupported');
  const paths = uniquePaths(usable.map((e) => e.path));
  const out: RawFile[] = [];
  for (let i = 0; i < usable.length; i++) out.push({ name: paths[i], data: await o.read(usable[i].id, budget) });
  return { zip: await zipOf(out), files: usable.length, skipped: files.length - usable.length };
}

async function zipOf(files: readonly RawFile[]): Promise<Blob> {
  const zf: ZipFile[] = [];
  for (const f of files) {
    const packed = f.data.length > 0 ? await deflate(f.data, 'deflate-raw') : f.data;
    zf.push(packed.length < f.data.length ? { name: f.name, data: packed, deflated: { size: f.data.length, crc: crc32(f.data) } } : { name: f.name, data: f.data });
  }
  return buildZip(zf);
}

/** Packs dropped files into a ZIP or a tar.gz. Names are made safe and unique, and every file sits at the top level. */
export async function createArchive(files: readonly RawFile[], format: 'zip' | 'tgz', limits = DEFAULT_LIMITS): Promise<Blob> {
  if (files.length === 0) throw new ArchiveError(ERR.empty, 'unsupported');
  if (files.length > limits.maxEntries || files.reduce((n, f) => n + f.data.length, 0) > limits.maxTotal) throw new ArchiveError(ERR.createTooBig, 'too_big');
  const names = uniqueNames(files.map((f) => f.name));
  const named = files.map((f, i) => ({ name: names[i], data: f.data }));
  if (format === 'zip') return zipOf(named);
  const gz = await deflate(buildTar(named), 'gzip');
  return new Blob([gz as BlobPart], { type: 'application/gzip' });
}
