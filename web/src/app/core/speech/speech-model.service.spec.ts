import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SpeechModelService } from './speech-model.service';
import { OLD_SPEECH_CACHES, SPEECH_CACHE, SPEECH_MODELS, modelFileUrl } from './speech-models';

// The test DOM has a Blob that Response cannot read; Node's own Blob works like the browser's.
const DomBlob = globalThis.Blob;
beforeAll(async () => {
  const name = 'node:buffer';
  globalThis.Blob = ((await import(/* @vite-ignore */ name)) as { Blob: typeof Blob }).Blob;
});
afterAll(() => { globalThis.Blob = DomBlob; });

const tiny = SPEECH_MODELS[0];
const sizes = new Map(tiny.files.map((f) => [modelFileUrl(tiny, f.path), f.size]));

function fakeWindow(serve: (url: string) => Response | Promise<Response>, estimate?: { usage: number; quota: number }) {
  const store = new Map<string, Response>();
  const cache = {
    match: async (url: string) => store.get(url)?.clone(),
    put: async (url: string, r: Response) => { store.set(url, r); },
    delete: async (url: string) => store.delete(url),
  };
  const fetched: string[] = [];
  const deletedCaches: string[] = [];
  const win = {
    caches: { open: async (name: string) => { expect(name).toBe(SPEECH_CACHE); return cache; }, delete: async (name: string) => { deletedCaches.push(name); return true; } },
    WebAssembly: {},
    navigator: { storage: { estimate: async () => estimate ?? { usage: 0, quota: 1e12 } } },
    fetch: async (url: string, init?: { signal?: AbortSignal }) => { fetched.push(url); if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError'); return serve(url); },
  };
  return { win, store, fetched, deletedCaches };
}

const ok = (url: string) => new Response(new Uint8Array(sizes.get(url) ?? 1), { status: 200, headers: { 'content-type': 'application/octet-stream' } });

function make(w: ReturnType<typeof fakeWindow>) {
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: w.win } }] });
  return TestBed.inject(SpeechModelService);
}

describe('SpeechModelService', () => {
  it('downloads every file once, only from /models/ on this site, and becomes ready', async () => {
    const w = fakeWindow(ok);
    const s = make(w);
    await s.refresh();
    expect(s.state('tiny').status).toBe('missing');
    expect(s.checked()).toBe(true);
    await s.download('tiny');
    expect(s.state('tiny').status).toBe('ready');
    expect(w.fetched).toHaveLength(tiny.files.length);
    expect(w.fetched.every((u) => u.startsWith('/models/whisper-tiny-5332fcc/'))).toBe(true);
    expect(s.progress('tiny')).toBe(1);
    expect(s.readyBytes()).toBe(tiny.bytes);
    // a second run finds everything and fetches nothing
    w.fetched.length = 0;
    await s.download('tiny');
    expect(w.fetched).toHaveLength(0);
  });

  it('says "not installed" for a 404 and for a page served in place of a file, and can retry', async () => {
    const w1 = fakeWindow(() => new Response('nope', { status: 404 }));
    const s1 = make(w1);
    await s1.download('tiny');
    expect(s1.state('tiny')).toMatchObject({ status: 'failed', failure: 'not-installed' });
    TestBed.resetTestingModule();
    const w2 = fakeWindow(() => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    const s2 = make(w2);
    await s2.download('tiny');
    expect(s2.state('tiny').failure).toBe('not-installed');
  });

  it('treats a short file as damaged and a dropped connection as interrupted', async () => {
    TestBed.resetTestingModule();
    const s1 = make(fakeWindow(() => new Response(new Uint8Array(5), { status: 200 })));
    await s1.download('tiny');
    expect(s1.state('tiny').failure).toBe('corrupt');
    TestBed.resetTestingModule();
    const s2 = make(fakeWindow(() => { throw new TypeError('Failed to fetch'); }));
    await s2.download('tiny');
    expect(s2.state('tiny').failure).toBe('interrupted');
  });

  it('keeps files from an interrupted attempt', async () => {
    TestBed.resetTestingModule();
    let n = 0;
    const w = fakeWindow((u) => (++n === 4 ? new Response('x', { status: 500 }) : ok(u)));
    const s = make(w);
    await s.download('tiny');
    expect(s.state('tiny').status).toBe('failed');
    expect(w.store.size).toBe(3);
    w.fetched.length = 0;
    await s.download('tiny');
    expect(s.state('tiny').status).toBe('ready');
    expect(w.fetched).toHaveLength(tiny.files.length - 3);
  });

  it('asks before using a data saver and refuses when there is no room', async () => {
    TestBed.resetTestingModule();
    const w = fakeWindow(ok);
    (w.win.navigator as unknown as { connection: object }).connection = { saveData: true };
    const s = make(w);
    await s.download('tiny');
    expect(s.saverPending()).toBe('tiny');
    expect(w.fetched).toHaveLength(0);
    await s.download('tiny', true);
    expect(s.state('tiny').status).toBe('ready');
    TestBed.resetTestingModule();
    const s2 = make(fakeWindow(ok, { usage: 0, quota: 10e6 }));
    await s2.download('tiny');
    expect(s2.state('tiny').failure).toBe('storage');
  });

  it('removes a model and forgets it', async () => {
    TestBed.resetTestingModule();
    const w = fakeWindow(ok);
    const s = make(w);
    await s.download('tiny');
    await s.remove('tiny');
    expect(s.state('tiny').status).toBe('missing');
    expect(w.store.size).toBe(0);
  });

  it('cancel stops the download without marking it failed', async () => {
    TestBed.resetTestingModule();
    const w = fakeWindow((u) => new Promise<Response>((resolve) => setTimeout(() => resolve(ok(u)), 30)));
    const s = make(w);
    const p = s.download('tiny');
    await new Promise((r) => setTimeout(r, 5));
    s.cancel('tiny');
    await p;
    expect(s.state('tiny').status).not.toBe('failed');
    expect(s.state('tiny').status).not.toBe('downloading');
  });

  it('deletes the cache of the old version and ignores files whose size is wrong', async () => {
    TestBed.resetTestingModule();
    const w = fakeWindow(ok);
    const s = make(w);
    for (const f of tiny.files) w.store.set(modelFileUrl(tiny, f.path), new Response('x', { headers: { 'content-length': String(f.size) } }));
    await s.refresh();
    expect(w.deletedCaches).toEqual([...OLD_SPEECH_CACHES]);
    expect(s.state('tiny').status).toBe('ready');
    w.store.set(modelFileUrl(tiny, 'tokenizer.json'), new Response('short', { headers: { 'content-length': '5' } }));
    await s.refresh();
    expect(s.state('tiny').status).toBe('missing');
    w.store.set(modelFileUrl(tiny, 'tokenizer.json'), new Response('no length header'));
    await s.refresh();
    expect(s.state('tiny').status).toBe('missing');
  });

  it('gives up on a download that stops delivering data', async () => {
    TestBed.resetTestingModule();
    const w = fakeWindow(() => new Response(new ReadableStream({ start() { /* never sends anything */ } }), { status: 200, headers: { 'content-type': 'application/octet-stream' } }));
    const s = make(w);
    s.stallMs = 20;
    await s.download('tiny');
    expect(s.state('tiny')).toMatchObject({ status: 'failed', failure: 'interrupted' });
  });
});
