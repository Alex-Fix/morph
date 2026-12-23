import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { readDocx } from './docx-file';
import { declaredZipSize, inflatedZipWithin, onlyChecked } from './zip-size';

/** A minimal ZIP with one stored entry, built by hand. */
function zipWith(uncompressed: number): ArrayBuffer {
  const name = new TextEncoder().encode('a.txt');
  const cd = new DataView(new ArrayBuffer(46 + name.length));
  cd.setUint32(0, 0x02014b50, true);
  cd.setUint32(24, uncompressed, true);
  cd.setUint16(28, name.length, true);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(10, 1, true);
  eocd.setUint32(12, cd.byteLength, true);
  eocd.setUint32(16, 0, true);
  const out = new Uint8Array(cd.byteLength + 22);
  out.set(new Uint8Array(cd.buffer), 0);
  out.set(new Uint8Array(eocd.buffer), cd.byteLength);
  return out.buffer;
}

describe('declaredZipSize', () => {
  it('reads the declared size', () => expect(declaredZipSize(zipWith(5000))).toBe(5000));
  it('returns null for non-zip data', () => {
    expect(declaredZipSize(new TextEncoder().encode('not a zip file at all, just text').buffer as ArrayBuffer)).toBeNull();
    expect(declaredZipSize(new ArrayBuffer(3))).toBeNull();
  });
});

/** A ZIP with one entry, deflated for real, whose header may declare a different size. */
async function realZip(content: Uint8Array, declared: number, method = 8): Promise<ArrayBuffer> {
  const packed = method === 8
    ? new Uint8Array(await new Response(new ReadableStream({ start(c) { c.enqueue(content); c.close(); } }).pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
    : content;
  const name = new TextEncoder().encode('a.xml');
  const local = new DataView(new ArrayBuffer(30 + name.length));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(26, name.length, true);
  const cd = new DataView(new ArrayBuffer(46 + name.length));
  cd.setUint32(0, 0x02014b50, true);
  cd.setUint16(10, method, true);
  cd.setUint32(20, packed.length, true);
  cd.setUint32(24, declared, true);
  cd.setUint16(28, name.length, true);
  cd.setUint32(42, 0, true);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(10, 1, true);
  eocd.setUint32(12, cd.byteLength, true);
  eocd.setUint32(16, local.byteLength + packed.length, true);
  const out = new Uint8Array(local.byteLength + packed.length + cd.byteLength + 22);
  out.set(new Uint8Array(local.buffer), 0);
  out.set(packed, local.byteLength);
  out.set(new Uint8Array(cd.buffer), local.byteLength + packed.length);
  out.set(new Uint8Array(eocd.buffer), local.byteLength + packed.length + cd.byteLength);
  return out.buffer;
}

describe('inflatedZipWithin', () => {
  it('accepts a small deflated entry', async () => {
    expect(await inflatedZipWithin(await realZip(new Uint8Array(1000).fill(65), 1000), 10_000)).toBe(true);
  });
  it('accepts a stored entry', async () => {
    expect(await inflatedZipWithin(await realZip(new Uint8Array(500).fill(66), 500, 0), 10_000)).toBe(true);
  });
  it('refuses an entry that inflates past the limit even when the header declares a tiny size', async () => {
    const zip = await realZip(new Uint8Array(2_000_000), 10);
    expect(declaredZipSize(zip)).toBe(10);
    expect(await inflatedZipWithin(zip, 100_000)).toBe(false);
  });
  it('returns null for non-zip data and unsupported methods', async () => {
    expect(await inflatedZipWithin(new TextEncoder().encode('not a zip file at all, just text').buffer as ArrayBuffer, 1000)).toBeNull();
    const bad = await realZip(new Uint8Array(10), 10, 0);
    new DataView(bad).setUint16(bad.byteLength - 22 - (46 + 5) + 10, 99, true);
    expect(await inflatedZipWithin(bad, 1000)).toBeNull();
  });
  it('also checks records beyond the count in the end record', async () => {
    const zip = new Uint8Array(await realZip(new Uint8Array(2_000_000), 10));
    // Two entries are not needed: the single record is hidden by a count of 0 and must still be read.
    new DataView(zip.buffer).setUint16(zip.byteLength - 22 + 10, 0, true);
    expect(await inflatedZipWithin(zip.buffer as ArrayBuffer, 100_000)).toBe(false);
    expect(declaredZipSize(zip.buffer as ArrayBuffer)).toBe(10);
  });
  it('adds up several entries that are each under the limit', async () => {
    const a = new Uint8Array(await realZip(new Uint8Array(60_000), 60_000));
    // Point two central records at the same entry by repeating the record.
    const eocdAt = a.byteLength - 22;
    const cdStart = new DataView(a.buffer).getUint32(eocdAt + 16, true);
    const cd = a.slice(cdStart, eocdAt);
    const out = new Uint8Array(a.byteLength + cd.length);
    out.set(a.slice(0, eocdAt), 0);
    out.set(cd, eocdAt);
    out.set(a.slice(eocdAt), eocdAt + cd.length);
    new DataView(out.buffer).setUint32(eocdAt + cd.length + 12, 2 * cd.length, true);
    expect(await inflatedZipWithin(out.buffer as ArrayBuffer, 100_000)).toBe(false);
    expect(await inflatedZipWithin(a.buffer as ArrayBuffer, 100_000)).toBe(true);
  });
  it('returns null for a truncated deflate stream', async () => {
    const zip = new Uint8Array(await realZip(new Uint8Array(5000).map((_, i) => i * 7), 5000));
    const dv = new DataView(zip.buffer);
    const cd = dv.getUint32(zip.byteLength - 22 + 16, true);
    dv.setUint32(cd + 20, dv.getUint32(cd + 20, true) - 5, true);
    expect(await inflatedZipWithin(zip.buffer as ArrayBuffer, 1_000_000)).toBeNull();
  });
});

describe('files that the unzip library would read differently', () => {
  const bytes = (b: ArrayBuffer) => new Uint8Array(b);
  it('refuses bytes in front of the ZIP: the library then looks for the list of files somewhere else', async () => {
    const real = bytes(zipWith(5000));
    const shifted = new Uint8Array(real.length * 2);
    shifted.set(bytes(zipWith(1)), 0); // a harmless list where the end record points
    shifted.set(real, real.length);
    expect(declaredZipSize(shifted.buffer)).toBeNull();
    expect(await inflatedZipWithin(shifted.buffer, 1e6)).toBeNull();
  });
  it('refuses ZIP64 records and marks', () => {
    const real = bytes(zipWith(5000));
    const end = real.length - 22;
    const located = new Uint8Array(real.length + 20);
    located.set(real.subarray(0, end));
    new DataView(located.buffer).setUint32(end, 0x07064b50, true);
    located.set(real.subarray(end), end + 20);
    expect(declaredZipSize(located.buffer)).toBeNull();
    // Also when the size of the list is made to fit.
    new DataView(located.buffer).setUint32(end + 20 + 12, end + 20, true);
    expect(declaredZipSize(located.buffer)).toBeNull();
    const many = real.slice();
    new DataView(many.buffer).setUint16(end + 10, 0xffff, true);
    expect(declaredZipSize(many.buffer)).toBeNull();
    expect(declaredZipSize(zipWith(0xffffffff))).toBeNull();
  });

  const refused = (b: BlobPart) => readDocx(new Blob([b])).then(() => null, (e: ToolError) => e.kind);
  it('refuses a small file whose real list of files stands in a ZIP64 record', async () => {
    // A harmless ZIP, with the list of a big one reached only through ZIP64.
    const big = new Uint8Array(await new JSZip().file('word/document.xml', new Uint8Array(3_000_000)).generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' }));
    const small = new Uint8Array(await new JSZip().file('word/document.xml', 'x').generateAsync({ type: 'arraybuffer' }));
    const bigEnd = big.length - 22;
    const smallEnd = small.length - 22;
    const bigList = new DataView(big.buffer).getUint32(bigEnd + 16, true);
    const record = new DataView(new ArrayBuffer(76));
    record.setUint32(0, 0x06064b50, true);
    record.setUint32(4, 44, true);
    record.setUint32(24, 1, true);
    record.setUint32(32, 1, true);
    record.setUint32(56, 0x07064b50, true);
    record.setUint32(64, bigEnd, true);
    record.setUint32(72, 1, true);
    const smallList = new DataView(small.buffer).getUint32(smallEnd + 16, true);
    const all = new Uint8Array([...big.subarray(0, bigEnd), ...new Uint8Array(record.buffer), ...small]);
    const v = new DataView(all.buffer);
    const base = bigEnd + 76;
    const end = base + smallEnd;
    v.setUint32(end + 16, base + smallList, true);
    v.setUint32(base + smallList + 42, base, true);
    // The library takes the place of the list from here, and checks that the sizes add up to the end record.
    v.setUint32(bigEnd + 48, bigList, true);
    v.setUint32(bigEnd + 40, end - bigList - 20 - 12 - 44, true);
    expect(await refused(all)).not.toBe('docx_invalid'); // without the marks it is a plain file
    for (const field of [4, 6]) {
      const marked = all.slice();
      new DataView(marked.buffer).setUint16(end + field, 0xffff, true);
      const opened = await JSZip.loadAsync(marked.buffer);
      expect((await opened.file('word/document.xml')!.async('uint8array')).length).toBe(3_000_000); // the way round is real
      expect(await refused(marked)).toBe('docx_invalid');
      expect(await inflatedZipWithin(marked.buffer, 100_000)).toBeNull();
      expect(onlyChecked(all.buffer, opened.files)).toBe(false);
    }
  });
  it('takes only entries that are the same bytes for the library and for this check', async () => {
    const zip = await new JSZip().file('a/b.xml', 'text '.repeat(100)).file('empty', '').generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
    const { files } = await JSZip.loadAsync(zip);
    expect(onlyChecked(zip, files)).toBe(true);
    expect(onlyChecked(zip.slice(0), files)).toBe(false);
    expect(onlyChecked(zip, { x: { dir: false } })).toBe(false);
  });
});
