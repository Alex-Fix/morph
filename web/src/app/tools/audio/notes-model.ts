import { ToolError } from '../../core/tool-runner/tool-runner';

/**
 * The pitch model: SwiftF0 0.3.0 (MIT). It is NOT part of the build and is never fetched from another site: deploy/fetch-models.sh
 * puts it on our own server (pinned GitHub commit, checked against deploy/models.sha256) and nginx serves it under /models/.
 */
export const NOTES_MODEL = {
  /** Folder under /models/. It ends with the start of the pinned commit, so a changed file gets a new address (nginx caches /models/ as immutable). */
  folder: 'swiftf0-9495fd3',
  /** The path in the repository, and so in the folder. */
  file: 'swift_f0/model.onnx',
  bytes: 135090,
  sha256: '6385e8c2ebc3872e82c9ff5946228de44cd3be77a750ea53698b7dbfe94b0a22',
} as const;
/** Absolute on purpose: the app can be opened under a language prefix such as /pl/. */
export const NOTES_MODEL_URL = `/models/${NOTES_MODEL.folder}/${NOTES_MODEL.file}`;

/** What can go wrong while getting files or running the model. All are in the list of kinds that statistics may name (core/stats/error-kind.ts). */
export type NotesFailure = 'not-installed' | 'interrupted' | 'corrupt' | 'oom' | 'engine' | 'unsupported';
export const notesFailure = (kind: NotesFailure): ToolError => new ToolError('Finding notes failed.', kind);

export const looksLikeMemory = (e: unknown): boolean => /memory|alloc|out of bounds|RangeError|abort\(/i.test(e instanceof Error ? `${e.name} ${e.message}` : String(e));

const STALL_MS = 30000;
type Fetch = (url: string) => Promise<Response>;

/** Reads a file of this site and reports how many bytes arrived. Gives up when nothing arrives for `stallMs`. Cancelling ends the worker, so there is no signal. */
export async function readFile(url: string, onBytes: (n: number) => void, fetchFn: Fetch = (u) => fetch(u, { credentials: 'omit' }), stallMs = STALL_MS): Promise<Uint8Array<ArrayBuffer>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const orStall = <T>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(notesFailure('interrupted')), stallMs); })]).finally(() => clearTimeout(timer));
  try {
    const res = await orStall(fetchFn(url));
    // A server without the file may answer 200 with the app's own page.
    if ([403, 404, 410].includes(res.status) || (res.headers.get('content-type') ?? '').startsWith('text/html')) throw notesFailure('not-installed');
    if (!res.ok || !res.body) throw notesFailure('interrupted');
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await orStall(reader.read());
      if (done) break;
      parts.push(value);
      got += value.length;
      onBytes(got);
    }
    const all = new Uint8Array(got);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    return all;
  } catch (e) {
    throw e instanceof ToolError ? e : notesFailure('interrupted');
  }
}

/** A file of a model on this site, with what it must be. */
export interface ModelFile { url: string; bytes: number; sha256: string }

async function intact(bytes: Uint8Array<ArrayBuffer>, file: ModelFile): Promise<boolean> {
  if (bytes.length !== file.bytes) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') === file.sha256;
}

type Storage = Pick<CacheStorage, 'open'> | undefined;

/** The checked model: the copy saved in this browser, or else a download that is then saved. */
export const getModel = (cacheName: string, onBytes: (n: number) => void, storage: Storage = globalThis.caches, fetchFn?: Fetch): Promise<Uint8Array<ArrayBuffer>> =>
  getModelFile({ url: NOTES_MODEL_URL, bytes: NOTES_MODEL.bytes, sha256: NOTES_MODEL.sha256 }, cacheName, [NOTES_MODEL_URL], onBytes, storage, fetchFn);

/** One file of a model. Everything in the cache that is not in `keep` is of an older version and goes. Works without a cache too, but then every run downloads it. */
export async function getModelFile(file: ModelFile, cacheName: string, keep: readonly string[], onBytes: (n: number) => void, storage: Storage = globalThis.caches, fetchFn?: Fetch): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await storage?.open(cacheName).catch(() => undefined);
  const hit = await cache?.match(file.url).catch(() => undefined);
  if (hit) {
    const saved = new Uint8Array(await hit.arrayBuffer());
    if (await intact(saved, file)) { onBytes(saved.length); return saved; }
  }
  const bytes = await readFile(file.url, onBytes, fetchFn);
  if (!(await intact(bytes, file))) throw notesFailure('corrupt');
  if (cache) {
    try {
      for (const old of await cache.keys()) { const path = typeof old === 'string' ? old : new URL(old.url).pathname; if (path === file.url || !keep.includes(path)) await cache.delete(old); }
      await cache.put(file.url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) } }));
    } catch { /* no room: this run works, and the next one downloads it again */ }
  }
  return bytes;
}

/** What the worker reports for any error: one with a known kind stays as it is, everything else becomes a kind without its text. */
export const toNotesFailure = (e: unknown): ToolError => (e instanceof ToolError ? e : notesFailure(looksLikeMemory(e) ? 'oom' : 'engine'));
