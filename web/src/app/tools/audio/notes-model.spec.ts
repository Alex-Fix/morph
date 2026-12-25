import { describe, expect, it, vi } from 'vitest';
import { errorKind } from '../../core/stats/error-kind';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { PIANO_FILES, PIANO_URLS } from './piano-model';
import { NOTES_MODEL, NOTES_MODEL_URL, getModel, getModelFile, looksLikeMemory, readFile, toNotesFailure } from './notes-model';

type Fs = { readFileSync(p: string, enc: string): string };
const node = 'node:fs';
const fs = (await import(/* @vite-ignore */ node)) as Fs;
const kind = (k: string) => expect.objectContaining({ kind: k });
const res = (body: BodyInit | null, init: ResponseInit = {}) => new Response(body, { headers: { 'content-type': 'application/octet-stream' }, ...init });

describe('the notes model manifest', () => {
  it('agrees with deploy/models.sha256, deploy/fetch-models.sh and the notice', () => {
    expect(NOTES_MODEL_URL).toBe('/models/swiftf0-9495fd3/swift_f0/model.onnx');
    const lines = fs.readFileSync('../deploy/models.sha256', 'utf8').split('\n').filter((l) => l.includes('swiftf0-'));
    expect(lines).toEqual([`${NOTES_MODEL.sha256}  ${NOTES_MODEL.folder}/${NOTES_MODEL.file}`]);
    const script = fs.readFileSync('../deploy/fetch-models.sh', 'utf8');
    expect(script).toContain(`[${NOTES_MODEL.folder}]=github:lars76/swift-f0`);
    expect(script).toMatch(new RegExp(`\\[${NOTES_MODEL.folder}\\]=${NOTES_MODEL.folder.slice(-7)}[0-9a-f]{33}`));
    expect(fs.readFileSync(`../deploy/notices/${NOTES_MODEL.folder}.txt`, 'utf8')).toContain('Lars Nieradzik');
  });
});

describe('readFile', () => {
  it('returns every byte and counts them', async () => {
    const seen: number[] = [];
    const out = await readFile('/x', (n) => seen.push(n), async () => res(new ReadableStream({ start(c) { c.enqueue(Uint8Array.of(1, 2)); c.enqueue(Uint8Array.of(3)); c.close(); } })));
    expect(Array.from(out)).toEqual([1, 2, 3]);
    expect(seen).toEqual([2, 3]);
  });
  it('tells a missing file from a broken connection', async () => {
    const none = () => undefined;
    await expect(readFile('/x', none, async () => res('no', { status: 404 }))).rejects.toEqual(kind('not-installed'));
    await expect(readFile('/x', none, async () => res('<html>', { headers: { 'content-type': 'text/html' } }))).rejects.toEqual(kind('not-installed'));
    await expect(readFile('/x', none, async () => res('no', { status: 503 }))).rejects.toEqual(kind('interrupted'));
    await expect(readFile('/x', none, async () => { throw new TypeError('Failed to fetch'); })).rejects.toEqual(kind('interrupted'));
    await expect(readFile('/x', none, () => new Promise(() => undefined), 5)).rejects.toEqual(kind('interrupted'));
  });
});

describe('getModel', () => {
  // The real file is not in the repository, so the checksum is made to fit a stand-in.
  const good = new Uint8Array(NOTES_MODEL.bytes).fill(7);
  const digestOf = (hex: string) => Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16)).buffer;
  const checksum = () => vi.spyOn(crypto.subtle, 'digest').mockImplementation(async (_a, d) => digestOf((d as Uint8Array)[0] === 7 ? NOTES_MODEL.sha256 : '00'.repeat(32)));
  function storage(saved?: Uint8Array<ArrayBuffer>) {
    const store = new Map<string, Response>(saved ? [[NOTES_MODEL_URL, res(saved)]] : []);
    const cache = { match: async (u: string) => store.get(u)?.clone(), keys: async () => [...store.keys()], delete: async (u: string) => store.delete(u), put: async (u: string, r: Response) => { store.set(u, r); } };
    return { store, open: async () => cache as unknown as Cache };
  }

  it('downloads once, checks it and keeps it', async () => {
    checksum();
    const s = storage();
    const fetchFn = vi.fn(async () => res(good));
    expect((await getModel('c', () => undefined, s, fetchFn)).length).toBe(NOTES_MODEL.bytes);
    expect(fetchFn).toHaveBeenCalledWith(NOTES_MODEL_URL);
    await getModel('c', () => undefined, s, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
  it('replaces a damaged copy and refuses a damaged download', async () => {
    checksum();
    const s = storage(new Uint8Array(NOTES_MODEL.bytes).fill(1));
    expect((await getModel('c', () => undefined, s, async () => res(good)))[0]).toBe(7);
    expect(new Uint8Array(await s.store.get(NOTES_MODEL_URL)!.clone().arrayBuffer())[0]).toBe(7);
    await expect(getModel('c', () => undefined, storage(), async () => res(new Uint8Array(NOTES_MODEL.bytes)))).rejects.toEqual(kind('corrupt'));
    await expect(getModel('c', () => undefined, storage(), async () => res(new Uint8Array(5).fill(7)))).rejects.toEqual(kind('corrupt'));
  });
  it('works without a cache', async () => {
    checksum();
    await expect(getModel('c', () => undefined, undefined, async () => res(good))).resolves.toHaveLength(NOTES_MODEL.bytes);
  });
});

it('getModelFile keeps the other files of the piano and drops those of an older version', async () => {
  const { heads } = PIANO_FILES;
  vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(Uint8Array.from(heads.sha256.match(/../g)!, (h) => parseInt(h, 16)).buffer);
  const old = '/models/piano-models-0/transkun.onnx';
  const others = PIANO_URLS.filter((u) => u !== heads.url);
  // As in a browser: the keys are requests with whole addresses.
  const store = new Set([...others, old]);
  const cache = { match: async () => undefined, keys: async () => [...store].map((u) => ({ url: `https://morph.example${u}` })), delete: async (r: { url: string }) => store.delete(new URL(r.url).pathname), put: async (u: string) => { store.add(u); } };
  await getModelFile(heads, 'c', PIANO_URLS, () => undefined, { open: async () => cache as unknown as Cache }, async () => res(new Uint8Array(heads.bytes)));
  expect([...store].sort()).toEqual([...PIANO_URLS].sort());
});

it('maps any error in the worker to a kind, without its text', () => {
  const known = new ToolError('x', 'corrupt');
  expect(toNotesFailure(known)).toBe(known);
  expect(toNotesFailure(new RangeError('Array buffer allocation failed'))).toEqual(kind('oom'));
  for (const e of [new Error('song.mp3 failed'), 'text', null]) {
    expect(toNotesFailure(e)).toEqual(kind('engine'));
    expect(toNotesFailure(e).message).not.toContain('song');
  }
});

it('names only kinds that statistics know', () => {
  for (const k of ['not-installed', 'interrupted', 'corrupt', 'oom', 'engine', 'unsupported', 'too-long']) expect(errorKind(new ToolError('x', k))).toBe(k);
  expect(looksLikeMemory(new RangeError('Array buffer allocation failed'))).toBe(true);
  expect(looksLikeMemory(new Error('bad node'))).toBe(false);
});
