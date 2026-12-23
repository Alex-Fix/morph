export interface ZipRecord { method: number; packed: number; size: number; local: number }

/**
 * Every central-directory record, or null when it can't be read. Records are read until the signature stops matching and the
 * count in the end record is ignored, because that is what the unzip library does: a lying count must not hide entries.
 */
export function zipRecords(buf: ArrayBuffer): ZipRecord[] | null {
  const v = new DataView(buf);
  const min = Math.max(0, buf.byteLength - 22 - 65535);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= min; i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  let p = v.getUint32(eocd + 16, true);
  // The list has to end where the end record starts. Bytes in front of the ZIP, or a ZIP64 record, would make the unzip library
  // read another list than the one checked here. No program writes a .docx like that, so such a file is not read at all.
  if (p + v.getUint32(eocd + 12, true) !== eocd) return null;
  if (eocd >= 20 && v.getUint32(eocd - 20, true) === 0x07064b50) return null;
  // The mark for ZIP64 can stand in any of these fields. A file in one piece has disk 0 in the first two.
  if (v.getUint16(eocd + 4, true) !== 0 || v.getUint16(eocd + 6, true) !== 0) return null;
  if (v.getUint16(eocd + 8, true) === 0xffff || v.getUint16(eocd + 10, true) === 0xffff) return null;
  const out: ZipRecord[] = [];
  while (p + 46 <= buf.byteLength && v.getUint32(p, true) === 0x02014b50) {
    out.push({ method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), local: v.getUint32(p + 42, true) });
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out.length && !out.some((r) => r.packed === 0xffffffff || r.size === 0xffffffff || r.local === 0xffffffff) ? out : null;
}

/**
 * Total uncompressed size declared by a ZIP file's central directory, or null when it can't be read.
 * A quick first check; `inflatedZipWithin` then counts what the entries really inflate to.
 */
export function declaredZipSize(buf: ArrayBuffer): number | null {
  const records = zipRecords(buf);
  return records ? records.reduce((sum, r) => sum + r.size, 0) : null;
}

/**
 * Inflates every entry of a ZIP (without keeping the result) and reports whether the real total stays within `limit` bytes.
 * The central directory can lie about sizes, so this counts the bytes actually produced and stops reading as soon as the limit is passed.
 * Returns null when the archive is unreadable or uses something other than stored or deflate entries (or ZIP64 markers).
 * Browsers without DecompressionStream skip this check and rely on the declared sizes.
 */
export async function inflatedZipWithin(buf: ArrayBuffer, limit: number): Promise<boolean | null> {
  const records = zipRecords(buf);
  if (!records) return null;
  if (typeof DecompressionStream === 'undefined') return true;
  const v = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let total = 0;
  for (const r of records) {
    const start = dataStart(v, r);
    if (start === null) return null;
    const data = bytes.subarray(start, start + r.packed);
    if (r.method === 0) {
      total += r.packed;
    } else if (r.method === 8) {
      if (r.packed === 0) continue;
      const reader = bytesStream(data).pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>).getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > limit) return false;
        }
      } catch {
        return null;
      } finally {
        reader.cancel().catch(() => undefined);
      }
    } else {
      return null;
    }
    if (total > limit) return false;
  }
  return true;
}

/** Where the data of an entry starts, or null when its own header is not where the list says. */
function dataStart(v: DataView, r: ZipRecord): number | null {
  if (r.local + 30 > v.byteLength || v.getUint32(r.local, true) !== 0x04034b50) return null;
  const start = r.local + 30 + v.getUint16(r.local + 26, true) + v.getUint16(r.local + 28, true);
  return start + r.packed > v.byteLength ? null : start;
}

/**
 * Whether everything the unzip library found is exactly what was checked here: the same bytes, unpacked in the same way.
 * It looks at a private field of the library (the version is fixed); when that is not there, the answer is no.
 */
export function onlyChecked(buf: ArrayBuffer, files: Readonly<Record<string, { dir: boolean }>>): boolean {
  const records = zipRecords(buf);
  if (!records) return false;
  const v = new DataView(buf);
  const checked = new Set(records.map((r) => `${dataStart(v, r)}:${r.packed}:${r.method}`));
  return Object.values(files).every((f) => {
    if (f.dir) return true;
    const data = (f as { _data?: { then?: unknown; compressedSize?: unknown; compressedContent?: unknown; compression?: { magic?: unknown } } })._data;
    if (typeof data?.then === 'function') return true; // an empty file: nothing is unpacked
    if (!data || typeof data.compressedSize !== 'number' || typeof data.compression?.magic !== 'string') return false;
    if (data.compressedSize === 0) return true;
    const content = data.compressedContent;
    const method = data.compression.magic.charCodeAt(0) | (data.compression.magic.charCodeAt(1) << 8);
    return content instanceof Uint8Array && content.buffer === buf && content.length === data.compressedSize && checked.has(`${content.byteOffset}:${content.length}:${method}`);
  });
}

function bytesStream(data: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream({ start(c) { c.enqueue(data); c.close(); } });
}
