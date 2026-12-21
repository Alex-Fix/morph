import { ArchiveError, ERR, Limits } from './archive-model';

type Format = 'deflate-raw' | 'gzip';

function streamOf(data: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(c) { c.enqueue(data); c.close(); } });
}

/** Reads a stream into one buffer. With `expected` (a trusted upper bound) the buffer is allocated once, with no second copy. */
async function collect(stream: ReadableStream<Uint8Array>, onChunk: (n: number) => void, expected?: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  const pre = expected === undefined ? null : new Uint8Array(expected);
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      onChunk(total);
      if (pre) pre.set(value, total - value.byteLength);
      else chunks.push(value);
    }
  } catch (e) {
    reader.cancel().catch(() => undefined);
    if (e instanceof ArchiveError) throw e;
    throw new ArchiveError(ERR.corrupt, 'corrupt');
  }
  if (pre) return total === pre.length ? pre : pre.subarray(0, total);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

function need(): void {
  if (typeof DecompressionStream === 'undefined' || typeof CompressionStream === 'undefined') throw new ArchiveError(ERR.noStreams, 'unsupported');
}

/**
 * Inflates `data` and returns the bytes. Counts the bytes actually produced (never a size the archive claims) and stops at
 * `maxBytes` (throwing `overLimit`) or when the compression ratio is extreme. With `preallocate`, `maxBytes` is trusted to be
 * small enough to allocate up front (the output buffer is then created once instead of joined from chunks).
 */
export async function inflate(data: Uint8Array, format: Format, maxBytes: number, overLimit: string, limits: Limits, preallocate = false): Promise<Uint8Array> {
  need();
  const ds = new DecompressionStream(format) as unknown as TransformStream<Uint8Array, Uint8Array>;
  const src = streamOf(data).pipeThrough(ds);
  return collect(src, (total) => {
    if (total > maxBytes) throw new ArchiveError(overLimit, 'too_big');
    if (total > limits.ratioFloor && total > limits.maxRatio * Math.max(1, data.length)) throw new ArchiveError(ERR.bomb, 'too_big');
  }, preallocate ? maxBytes : undefined);
}

/** Compresses `data` (raw deflate or gzip). */
export async function deflate(data: Uint8Array, format: Format): Promise<Uint8Array> {
  need();
  const cs = new CompressionStream(format) as unknown as TransformStream<Uint8Array, Uint8Array>;
  return collect(streamOf(data).pipeThrough(cs), () => undefined);
}
