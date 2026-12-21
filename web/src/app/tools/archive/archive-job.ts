import { DEFAULT_LIMITS, ArchiveError, ERR, Listing } from './archive-model';
import { createArchive, extractAllOpened, extractOpened, listOpened, Opened, openArchive } from './archive';
import { downloadName } from './archive-names';

/** Work for the worker. Files are passed as Blobs (not copied) and read inside the worker. Nothing here carries content to the network. */
export type ArchiveJob =
  | { op: 'list'; file: Blob; name: string }
  | { op: 'extract'; file: Blob; name: string; id: number }
  | { op: 'extractAll'; file: Blob; name: string }
  | { op: 'release' }
  | { op: 'create'; files: { name: string; blob: Blob }[]; format: 'zip' | 'tgz' };

export type ArchiveResult =
  | { op: 'list'; listing: Listing }
  | { op: 'released' }
  | { op: 'file'; name: string; blob: Blob }
  | { op: 'archive'; blob: Blob; files: number; skipped: number };

async function bytesOf(b: Blob): Promise<Uint8Array> {
  if (b.size > DEFAULT_LIMITS.maxInput) throw new ArchiveError(ERR.tooBig, 'too_big');
  return new Uint8Array(await b.arrayBuffer());
}

/**
 * The archive opened last, kept in the worker so unpacking single files does not read (and, for a tar.gz, inflate) it again.
 * It is replaced when another file is opened and dropped on `release` (the page lets go of the file) or when the worker ends.
 */
let cache: { name: string; size: number; opened: Opened } | null = null;

/**
 * A Blob is cloned on every message, so it is matched by name and size, and opening ("list") always starts afresh:
 * a new file from the page can never be answered from an older one.
 */
async function opened(file: Blob, name: string, fresh = false): Promise<Opened> {
  if (!fresh && cache && cache.name === name && cache.size === file.size) return cache.opened;
  cache = null;
  const o = await openArchive(await bytesOf(file), name);
  cache = { name, size: file.size, opened: o };
  return o;
}

export async function runArchiveJob(job: ArchiveJob): Promise<ArchiveResult> {
  switch (job.op) {
    case 'release':
      cache = null;
      return { op: 'released' };
    case 'list':
      return { op: 'list', listing: listOpened(await opened(job.file, job.name, true)) };
    case 'extract': {
      const r = await extractOpened(await opened(job.file, job.name), job.id);
      return { op: 'file', name: downloadName(r.path), blob: new Blob([r.data as BlobPart], { type: 'application/octet-stream' }) };
    }
    case 'extractAll': {
      const r = await extractAllOpened(await opened(job.file, job.name));
      return { op: 'archive', blob: r.zip, files: r.files, skipped: r.skipped };
    }
    case 'create': {
      if (job.files.reduce((n, f) => n + f.blob.size, 0) > DEFAULT_LIMITS.maxTotal) throw new ArchiveError(ERR.createTooBig, 'too_big');
      const raw = [];
      for (const f of job.files) raw.push({ name: f.name, data: new Uint8Array(await f.blob.arrayBuffer()) });
      const blob = await createArchive(raw, job.format);
      return { op: 'archive', blob, files: raw.length, skipped: 0 };
    }
  }
}
