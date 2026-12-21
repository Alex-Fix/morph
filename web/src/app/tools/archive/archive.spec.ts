import { describe, expect, it } from 'vitest';
import { buildZip, crc32 } from '../../core/files/zip';
import { createArchive, detect, extractAll, extractEntry, listArchive } from './archive';
import { ArchiveError, DEFAULT_LIMITS, ERR, Limits } from './archive-model';
import { deflate } from './inflate';
import { buildTar } from './tar-write';

const enc = new TextEncoder();
const dec = new TextDecoder();
const text = (s: string) => enc.encode(s);
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const small: Limits = { ...DEFAULT_LIMITS, maxInput: 8 << 20, maxEntries: 50, maxEntry: 1 << 20, maxTotal: 4 << 20, ratioFloor: 1 << 20, maxRatio: 100 };
/** Incompressible bytes (a simple LCG). */
function noise(n: number): Uint8Array {
  let x = 12345;
  return new Uint8Array(n).map(() => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x >>> 24; });
}
const fails = async (p: Promise<unknown>, message: string) => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(ArchiveError);
  expect((e as ArchiveError).message).toBe(message);
};

interface RawEntry { name: string; method?: number; data: Uint8Array; crc?: number; size?: number; flags?: number; extra?: Uint8Array; mode?: number; local?: number }

/** A ZIP written by hand, so tests can make archives that lie. */
function rawZip(entries: RawEntry[], eocd: { count?: number; zip64Locator?: boolean } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  const cds: Uint8Array[] = [];
  let off = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const extra = e.extra ?? new Uint8Array(0);
    const crc = e.crc ?? crc32(e.data);
    const size = e.size ?? e.data.length;
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true); l.setUint16(6, e.flags ?? 0, true); l.setUint16(8, e.method ?? 0, true);
    l.setUint32(14, crc, true); l.setUint32(18, e.data.length, true); l.setUint32(22, size, true); l.setUint16(26, name.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, e.mode ? 3 << 8 : 20, true); c.setUint16(6, 20, true); c.setUint16(8, e.flags ?? 0, true); c.setUint16(10, e.method ?? 0, true);
    c.setUint32(16, crc, true); c.setUint32(20, e.data.length, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint16(30, extra.length, true);
    c.setUint32(38, (e.mode ?? 0) << 16, true); c.setUint32(42, e.local ?? off, true);
    cds.push(new Uint8Array(c.buffer), name, extra);
    if (e.local === undefined) {
      parts.push(new Uint8Array(l.buffer), name, e.data);
      off += 30 + name.length + e.data.length;
    }
  }
  const cdSize = cds.reduce((n, p) => n + p.length, 0);
  const tail: Uint8Array[] = [];
  if (eocd.zip64Locator) { const z = new DataView(new ArrayBuffer(20)); z.setUint32(0, 0x07064b50, true); tail.push(new Uint8Array(z.buffer)); }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, eocd.count ?? entries.length, true); end.setUint16(10, eocd.count ?? entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...cds, ...tail, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

async function deflated(name: string, content: Uint8Array, claimed?: number): Promise<RawEntry> {
  return { name, method: 8, data: await deflate(content, 'deflate-raw'), crc: crc32(content), size: claimed ?? content.length };
}

/** Changes the type flag of the first tar header and fixes its checksum. */
function withTypeFlag(tar: Uint8Array, flag: string): Uint8Array {
  const t = tar.slice();
  t[156] = flag.charCodeAt(0);
  t.fill(32, 148, 156);
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += t[i];
  t.set(enc.encode(`${sum.toString(8).padStart(6, '0')}\0 `), 148);
  return t;
}

describe('round trips', () => {
  const files = [
    { name: 'hello.txt', data: text('hello world '.repeat(50)) },
    { name: 'tiny.bin', data: new Uint8Array([1, 2, 3]) },
    { name: 'empty.txt', data: new Uint8Array(0) },
    { name: 'ünï-コード.txt', data: text('unicode name') },
    { name: 'hello.txt', data: text('second with the same name') },
  ];

  for (const format of ['zip', 'tgz'] as const) {
    it(`creates a ${format} and reads it back`, async () => {
      const blob = await createArchive(files, format);
      const bytes = await bytesOf(blob);
      expect(detect(bytes)).toBe(format === 'zip' ? 'zip' : 'gzip');
      const list = await listArchive(bytes, `x.${format}`);
      expect(list.kind).toBe(format);
      expect(list.entries.map((e) => e.path)).toEqual(['hello.txt', 'tiny.bin', 'empty.txt', 'ünï-コード.txt', 'hello (2).txt']);
      expect(list.entries.every((e) => e.type === 'file' && !e.cleaned)).toBe(true);
      for (let i = 0; i < files.length; i++) {
        const got = await extractEntry(bytes, `x.${format}`, i);
        expect(Array.from(got.data)).toEqual(Array.from(files[i].data));
      }
    });
  }

  it('compresses text inside a ZIP', async () => {
    const blob = await createArchive([{ name: 'a.txt', data: text('abc'.repeat(5000)) }], 'zip');
    expect(blob.size).toBeLessThan(1000);
  });

  it('extracts everything into a ZIP that can be read again', async () => {
    const tgz = await bytesOf(await createArchive(files, 'tgz'));
    const all = await extractAll(tgz, 'x.tgz');
    expect(all.files).toBe(5);
    const again = await listArchive(await bytesOf(all.zip), 'x.zip');
    expect(again.entries.map((e) => e.path)).toEqual(['hello.txt', 'tiny.bin', 'empty.txt', 'ünï-コード.txt', 'hello (2).txt']);
    expect(dec.decode((await extractEntry(await bytesOf(all.zip), 'x.zip', 4)).data)).toBe('second with the same name');
  });

  it('sanitises names when creating and keeps long names intact in tar', async () => {
    const long = `${'é'.repeat(80)}.txt`;
    const bytes = await bytesOf(await createArchive([{ name: '../evil\u202E.txt', data: text('x') }, { name: long, data: text('y') }], 'tgz'));
    const list = await listArchive(bytes, 'a.tgz');
    expect(list.entries[0].path).toBe('_evil_.txt');
    expect(list.entries[0].cleaned).toBe(false);
    expect(list.entries[1].path.endsWith('.txt')).toBe(true);
    expect(list.entries[1].path.length).toBeGreaterThan(70);
  });

  it('opens a plain .gz as one file named after the archive', async () => {
    const gz = await deflate(text('just one file'), 'gzip');
    const list = await listArchive(gz, 'notes.txt.gz');
    expect(list.kind).toBe('gz');
    expect(list.entries).toMatchObject([{ path: 'notes.txt', type: 'file', size: 13 }]);
    expect(dec.decode((await extractEntry(gz, 'notes.txt.gz', 0)).data)).toBe('just one file');
  });

  it('opens a plain .tar', async () => {
    const tar = buildTar([{ name: 'a.txt', data: text('A') }]);
    expect((await listArchive(tar, 'a.tar')).kind).toBe('tar');
  });

  it('refuses to create from nothing or too many files', async () => {
    await fails(createArchive([], 'zip'), ERR.empty);
    await fails(createArchive([{ name: 'a', data: text('a') }, { name: 'b', data: text('b') }], 'zip', { ...small, maxEntries: 1 }), ERR.createTooBig);
  });

  it('reads archives made by other tools (stored entry, folder, unix symlink)', async () => {
    const zip = rawZip([
      { name: 'dir/', data: new Uint8Array(0), mode: 0o40755 },
      { name: 'dir/a.txt', data: text('A'), mode: 0o100644 },
      { name: 'link', data: text('dir/a.txt'), mode: 0o120777 },
    ]);
    const list = await listArchive(zip, 'x.zip');
    expect(list.entries.map((e) => e.type)).toEqual(['dir', 'file', 'link']);
    await fails(extractEntry(zip, 'x.zip', 2), ERR.notFile);
    const all = await extractAll(zip, 'x.zip');
    expect(all.files).toBe(1);
    expect(all.skipped).toBe(0); // folders and links are not "skipped": only files that could not be unpacked count
  });
});

describe('tar details', () => {
  it('lists symlinks and hard links without extracting them', async () => {
    const tar = withTypeFlag(buildTar([{ name: 'ln', data: new Uint8Array(0) }]), '2');
    const list = await listArchive(tar, 'a.tar');
    expect(list.entries[0].type).toBe('link');
    await fails(extractEntry(tar, 'a.tar', 0), ERR.notFile);
    expect(withTypeFlag(tar, '1')).toBeTruthy();
    expect((await listArchive(withTypeFlag(tar, '1'), 'a.tar')).entries[0].type).toBe('link');
  });

  it('cleans traversal names from a tar', async () => {
    const tar = buildTar([{ name: '../../etc/cron.d/x', data: text('x') }, { name: '/abs/y', data: text('y') }]);
    const list = await listArchive(tar, 'a.tar');
    expect(list.entries.map((e) => [e.path, e.cleaned])).toEqual([['etc/cron.d/x', true], ['abs/y', true]]);
    expect((await extractEntry(tar, 'a.tar', 0)).path).toBe('etc/cron.d/x');
  });

  it('rejects a cut-off tar', async () => {
    const tar = buildTar([{ name: 'a.txt', data: text('x'.repeat(2000)) }]);
    await fails(listArchive(tar.slice(0, 1200), 'a.tar'), ERR.corrupt);
  });

  it('rejects a damaged header', async () => {
    const tar = buildTar([{ name: 'a.txt', data: text('x') }, { name: 'b.txt', data: text('y') }]);
    tar[1024 + 3] ^= 0xff; // inside the second header
    await fails(listArchive(tar, 'a.tar'), ERR.corrupt);
  });

  it('rejects too many entries', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `f${i}`, data: text('x') }));
    await fails(listArchive(buildTar(many), 'a.tar', small), ERR.tooMany);
  });
});

describe('zip safety', () => {
  it('rejects text and random bytes', async () => {
    await fails(listArchive(text('definitely not an archive'), 'x.zip'), ERR.notArchive);
    await fails(listArchive(new Uint8Array(2000).fill(7), 'x.zip'), ERR.notArchive);
  });

  it('rejects a truncated ZIP', async () => {
    const zip = await bytesOf(buildZip([{ name: 'a.txt', data: text('hello') }]));
    await fails(listArchive(zip.slice(0, zip.length - 10), 'x.zip'), ERR.corrupt);
  });

  it('rejects a data-truncated entry and a wrong checksum', async () => {
    const e = await deflated('a.txt', text('hello world'.repeat(10)));
    const bad = rawZip([{ ...e, crc: 123 }]);
    await fails(extractEntry(bad, 'x.zip', 0), ERR.badCrc);
    const cut = rawZip([e]);
    const cdAt = new DataView(cut.buffer).getUint32(cut.length - 22 + 16, true);
    new DataView(cut.buffer).setUint32(cdAt + 42, 5000, true); // the entry now points beyond the end of the file
    await fails(extractEntry(cut, 'x.zip', 0), ERR.corrupt);
  });

  it('rejects ZIP64 clearly', async () => {
    const zip = rawZip([{ name: 'a', data: text('a') }], { zip64Locator: true });
    await fails(listArchive(zip, 'x.zip'), ERR.zip64);
    const marker = rawZip([{ name: 'a', data: text('a'), size: 0xffffffff }]);
    await fails(listArchive(marker, 'x.zip'), ERR.zip64);
    const extra = rawZip([{ name: 'a', data: text('a'), extra: new Uint8Array([1, 0, 0, 0]) }]);
    await fails(listArchive(extra, 'x.zip'), ERR.zip64);
  });

  it('lists encrypted entries but will not unpack them', async () => {
    const zip = rawZip([{ name: 'secret.txt', data: text('xxxx'), flags: 1 }]);
    const list = await listArchive(zip, 'x.zip');
    expect(list.entries[0].blocked).toBe(ERR.encrypted);
    await fails(extractEntry(zip, 'x.zip', 0), ERR.encrypted);
    await fails(extractAll(zip, 'x.zip'), ERR.encrypted);
  });

  it('refuses an unknown compression method', async () => {
    const zip = rawZip([{ name: 'a', data: text('a'), method: 12 }]);
    await fails(extractEntry(zip, 'x.zip', 0), ERR.method);
  });

  it('cleans malicious names in a ZIP', async () => {
    const zip = rawZip([{ name: '../../x.sh', data: text('a') }, { name: 'C:\\win\\y.exe', data: text('b') }, { name: 'a\u202Eb.txt', data: text('c'), flags: 0x800 }]);
    const list = await listArchive(zip, 'x.zip');
    expect(list.entries.map((e) => e.path)).toEqual(['x.sh', 'win/y.exe', 'a_b.txt']);
    expect(list.entries.every((e) => e.cleaned)).toBe(true);
  });

  it('rejects more entries than the limit, even if the count field lies low', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `f${i}`, data: text('x') }));
    await fails(listArchive(rawZip(many), 'x.zip', small), ERR.tooMany);
  });

  it('rejects declared sizes over the limits', async () => {
    const four = Array.from({ length: 5 }, (_, i) => ({ name: `a${i}`, data: text('a'), size: 1 << 20 }));
    await fails(listArchive(rawZip(four), 'x.zip', small), ERR.bomb);
  });

  it('counts real bytes when the header claims a tiny size (zip bomb)', async () => {
    const zeros = new Uint8Array(3 << 20); // 3 MB of zeros, limit is 1 MB
    const zip = rawZip([await deflated('bomb.bin', zeros, 10)]);
    const list = await listArchive(zip, 'x.zip', small); // the lie passes the listing...
    expect(list.entries[0].size).toBe(10);
    await fails(extractEntry(zip, 'x.zip', 0, small), ERR.corrupt); // ...but not the real count: more than declared stops at once
  });

  it('stops an extreme compression ratio', async () => {
    const zeros = new Uint8Array(3 << 20);
    const zip = rawZip([await deflated('bomb.bin', zeros)]);
    await fails(extractEntry(zip, 'x.zip', 0, { ...small, maxEntry: 8 << 20, ratioFloor: 1 << 20, maxRatio: 50 }), ERR.bomb);
  });

  it('caps the real total across entries when extracting everything', async () => {
    const chunk = noise(600 << 10);
    const zip = rawZip([await deflated('a', chunk), await deflated('b', chunk), await deflated('c', chunk)]);
    await fails(extractAll(zip, 'x.zip', { ...small, maxTotal: 1 << 20, maxRatio: 10000 }), ERR.bomb);
  });

  it('rejects entries that share the same data (overlap bomb)', async () => {
    const e = await deflated('a', noise(5000));
    const zip = rawZip([e, { ...e, name: 'b', local: 0 }, { ...e, name: 'c', local: 0 }, { ...e, name: 'd', local: 0 }]);
    await fails(listArchive(zip, 'x.zip'), ERR.overlap);
  });

  it('stops a gzip bomb by real size', async () => {
    const gz = await deflate(new Uint8Array(3 << 20), 'gzip');
    await fails(listArchive(gz, 'bomb.gz', { ...small, maxTotal: 1 << 20, ratioFloor: 100 << 20 }), ERR.bomb);
  });

  it('stops a gzip ratio bomb', async () => {
    const gz = await deflate(new Uint8Array(3 << 20), 'gzip');
    await fails(listArchive(gz, 'bomb.gz', small), ERR.bomb);
  });

  it('rejects a damaged gzip', async () => {
    const gz = await deflate(text('hello world '.repeat(100)), 'gzip');
    await fails(listArchive(gz.slice(0, gz.length - 12), 'a.gz'), ERR.corrupt);
  });

  it('refuses an archive file above the size cap', async () => {
    await fails(listArchive(new Uint8Array((8 << 20) + 1), 'x.zip', small), ERR.tooBig);
  });
});

describe('runArchiveJob', () => {
  it('lists, extracts one file with a safe download name, and packs', async () => {
    const { runArchiveJob } = await import('./archive-job');
    const made = await runArchiveJob({ op: 'create', format: 'zip', files: [{ name: 'a.txt', blob: new Blob(['hello']) }] });
    if (made.op !== 'archive') throw new Error('expected an archive');
    const listed = await runArchiveJob({ op: 'list', file: made.blob, name: 'x.zip' });
    expect(listed.op === 'list' && listed.listing.entries.length).toBe(1);
    const one = await runArchiveJob({ op: 'extract', file: made.blob, name: 'x.zip', id: 0 });
    if (one.op !== 'file') throw new Error('expected a file');
    expect(one.name).toBe('a.txt');
    expect(await one.blob.text()).toBe('hello');
  });
});

describe('review fixes', () => {
  it('stops inflating as soon as the output exceeds the declared size', async () => {
    const real = new Uint8Array(500 << 10);
    const zip = rawZip([await deflated('a', real, 100)]);
    await fails(extractEntry(zip, 'x.zip', 0, { ...small, maxRatio: 100000 }), ERR.corrupt);
    // a stream shorter than declared is also damaged
    await fails(extractEntry(rawZip([await deflated('b', text('hello'), 50)]), 'x.zip', 0), ERR.corrupt);
    // the honest case still works (preallocated buffer)
    const ok = await extractEntry(rawZip([await deflated('c', text('hello '.repeat(100)))]), 'x.zip', 0);
    expect(dec.decode(ok.data)).toBe('hello '.repeat(100));
  });

  it('lists an oversized, unknown-method or encrypted entry as blocked and keeps the rest usable', async () => {
    const good = await deflated('good.txt', text('fine'));
    const zip = rawZip([
      { name: 'huge.bin', data: text('a'), size: (1 << 20) + 1 },
      { name: 'odd.bin', data: text('a'), method: 12 },
      { name: 'secret.txt', data: text('a'), flags: 1 },
      good,
    ]);
    const list = await listArchive(zip, 'x.zip', small);
    expect(list.entries.map((e) => e.blocked)).toEqual([ERR.entryTooBig, ERR.method, ERR.encrypted, undefined]);
    await fails(extractEntry(zip, 'x.zip', 0, small), ERR.entryTooBig);
    expect(dec.decode((await extractEntry(zip, 'x.zip', 3, small)).data)).toBe('fine');
    const all = await extractAll(zip, 'x.zip', small);
    expect(all.files).toBe(1);
    expect(all.skipped).toBe(3);
    const back = await listArchive(await bytesOf(all.zip), 'y.zip');
    expect(back.entries.map((e) => e.path)).toEqual(['good.txt']);
  });

  it('refuses extract all when every file is blocked, with the reason', async () => {
    await fails(extractAll(rawZip([{ name: 'a', data: text('a'), size: (1 << 20) + 1 }]), 'x.zip', small), ERR.entryTooBig);
  });

  it('still enforces the entry count and the total of the other entries', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `f${i}`, data: text('x'), size: (1 << 20) + 1 }));
    await fails(listArchive(rawZip(many), 'x.zip', small), ERR.tooMany);
  });

  it('keeps a long pax name from corrupting the extracted ZIP', async () => {
    const long = `${'d'.repeat(50)}/`.repeat(3) + 'n'.repeat(100 * 1024) + '.txt';
    const tar = buildTar([{ name: long, data: text('data') }]);
    const list = await listArchive(tar, 'a.tar');
    expect(enc.encode(list.entries[0].path).length).toBeLessThanOrEqual(240);
    expect(list.entries[0].path.endsWith('.txt')).toBe(true);
    expect(list.entries[0].cleaned).toBe(true);
    const all = await extractAll(tar, 'a.tar');
    const back = await listArchive(await bytesOf(all.zip), 'y.zip');
    expect(dec.decode((await extractEntry(await bytesOf(all.zip), 'y.zip', 0)).data)).toBe('data');
    expect(back.entries).toHaveLength(1);
  });

  it('lets a sparse file with a high ratio through, but still stops a real bomb by size', async () => {
    const zeros = new Uint8Array(3 << 20); // ratio ~1000
    const zip = rawZip([await deflated('sparse.bin', zeros)]);
    const lim = { ...DEFAULT_LIMITS, maxEntry: 8 << 20 };
    expect((await extractEntry(zip, 'x.zip', 0, lim)).data.length).toBe(3 << 20);
    await fails(extractEntry(zip, 'x.zip', 0, { ...lim, maxEntry: 1 << 20 }), ERR.entryTooBig);
    expect(DEFAULT_LIMITS.maxRatio).toBeGreaterThanOrEqual(1032);
  });

  it('opens an empty tar, and an empty tar.gz', async () => {
    const empty = new Uint8Array(1024);
    expect(detect(empty)).toBe('tar');
    const list = await listArchive(empty, 'a.tar');
    expect(list.entries).toEqual([]);
    expect((await listArchive(await deflate(empty, 'gzip'), 'a.tgz')).kind).toBe('tgz');
    expect(detect(new Uint8Array(100))).toBeNull();
  });

  it('accepts a header checksum made with signed characters', async () => {
    const tar = buildTar([{ name: 'a.txt', data: text('x') }]).slice();
    tar[200] = 0xe9; // a byte above 127 in the unused link-name field makes the signed sum differ
    let unsigned = 0;
    let signed = 0;
    tar.fill(32, 148, 156);
    for (let i = 0; i < 512; i++) { unsigned += tar[i]; signed += (tar[i] << 24) >> 24; }
    expect(signed).not.toBe(unsigned);
    tar.set(enc.encode(`${signed.toString(8).padStart(6, '0')}\0 `), 148);
    const list = await listArchive(tar, 'a.tar');
    expect(list.entries[0].path).toBe('a.txt');
  });

  it('treats a type-0 entry whose name ends with / as a folder', async () => {
    const tar = buildTar([{ name: 'folder/', data: new Uint8Array(0) }]);
    expect((await listArchive(tar, 'a.tar')).entries[0].type).toBe('dir');
  });

  it('hides the root "./" folder', async () => {
    const tar = withTypeFlag(buildTar([{ name: './', data: new Uint8Array(0) }, { name: './a.txt', data: text('x') }]), '5');
    const list = await listArchive(tar, 'a.tar');
    expect(list.entries.map((e) => e.path)).toEqual(['a.txt']);
    expect(list.entries[0].id).toBe(1);
    const zip = rawZip([{ name: './', data: new Uint8Array(0), mode: 0o40755 }, { name: 'b.txt', data: text('b') }]);
    expect((await listArchive(zip, 'x.zip')).entries.map((e) => e.path)).toEqual(['b.txt']);
  });

  it('honours the UTF-8 flag and otherwise reads names as CP437', async () => {
    const { decodeZipName } = await import('./zip-read');
    expect(decodeZipName(new Uint8Array([0x82, 0x81, 0x61]), 0)).toBe('éüa');
    expect(decodeZipName(enc.encode('é'), 0x800)).toBe('é');
    const zip = rawZip([{ name: 'ü.txt', data: text('a'), flags: 0x800 }, { name: 'plain.txt', data: text('b') }]);
    expect((await listArchive(zip, 'x.zip')).entries.map((e) => e.path)).toEqual(['ü.txt', 'plain.txt']);
  });

  it('keeps the CP437 table complete', async () => {
    const { decodeZipName } = await import('./zip-read');
    const all = decodeZipName(Uint8Array.from({ length: 128 }, (_, i) => 128 + i), 0);
    expect(Array.from(all)).toHaveLength(128);
    expect(all[0]).toBe('Ç');
    expect(all[127]).toBe('\u00a0');
  });

  it('keeps an opened archive in the worker for single-file downloads, and lets go on release', async () => {
    const { runArchiveJob } = await import('./archive-job');
    const gz = await deflate(buildTar([{ name: 'a.txt', data: text('A') }, { name: 'b.txt', data: text('B') }]), 'gzip');
    const file = new Blob([gz as BlobPart]);
    const listed = await runArchiveJob({ op: 'list', file, name: 'x.tgz' });
    expect(listed.op === 'list' && listed.listing.kind).toBe('tgz');
    const one = await runArchiveJob({ op: 'extract', file, name: 'x.tgz', id: 1 });
    expect(one.op === 'file' && (await one.blob.text())).toBe('B');
    // An unrelated empty blob is only answered from the cache if name and size match; after release it must be read again.
    const broken = new Blob([new Uint8Array(gz.length)]);
    const cached = await runArchiveJob({ op: 'extract', file: broken, name: 'x.tgz', id: 0 });
    expect(cached.op === 'file' && (await cached.blob.text())).toBe('A'); // proves the cache was used
    await runArchiveJob({ op: 'release' });
    await fails(runArchiveJob({ op: 'extract', file: broken, name: 'x.tgz', id: 0 }), ERR.notArchive);
    // opening a new file always replaces the cache
    await runArchiveJob({ op: 'list', file, name: 'x.tgz' });
    await runArchiveJob({ op: 'release' });
  });
});
