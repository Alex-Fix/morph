import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The worker's own start-up, with a fake global scope: the engine loads, then the scope is locked down, and when a
// removal fails the engine is never used. Tests run from web/.

type Reply = { id: number; type: string; kind?: string; output?: unknown };

describe('javascript worker start-up', () => {
  const replies: Reply[] = [];
  let listener: (ev: { data: unknown }) => Promise<void>;
  let status = 404;
  const fetched: string[] = [];
  /** A scope where one of the extra globals cannot be removed or shadowed. */
  const scope: Record<string, unknown> = { location: { origin: 'https://morph.test' }, fetch: () => 0, caches: {} };

  beforeAll(async () => {
    const name = 'node:fs';
    const fs = (await import(/* @vite-ignore */ name)) as { readFileSync(p: string): Uint8Array<ArrayBuffer> };
    const files: Record<string, string> = { 'quickjs.wasm': 'quickjs.wasm', 'encoding.so': 'extensions/encoding/encoding.so', 'structured-clone.so': 'extensions/structured-clone/structured-clone.so' };
    Object.defineProperty(scope, 'fontsDummy', { value: 1 });
    Object.defineProperty(scope, 'fetchLater', { value: () => 0, configurable: false, writable: false });
    vi.stubGlobal('self', scope);
    vi.stubGlobal('fetch', async (url: string) => {
      fetched.push(url);
      return status === 200 ? new Response(fs.readFileSync(`node_modules/quickjs-wasi/${files[url.split('/').pop()!]}`)) : new Response('', { status });
    });
    vi.stubGlobal('postMessage', (m: Reply) => replies.push(m));
    const add = vi.spyOn(globalThis, 'addEventListener').mockImplementation(((type: string, fn: typeof listener) => { if (type === 'message') listener = fn; }) as typeof addEventListener);
    await import('./javascript.worker');
    add.mockRestore();
  });
  afterAll(() => vi.unstubAllGlobals());

  async function send(input: unknown): Promise<Reply> {
    replies.length = 0;
    await listener({ data: { id: 1, input } });
    return replies.at(-1)!;
  }

  it('refuses a malformed job without loading anything', async () => {
    expect(await send({ op: 'eval', source: '1' })).toMatchObject({ type: 'error', kind: 'bad_job' });
    expect(fetched).toEqual([]);
  });

  it('reports load_failed when a file is missing, and loads again on the next request', async () => {
    expect(await send({ op: 'init' })).toMatchObject({ type: 'error', kind: 'load_failed' });
    expect(fetched).toHaveLength(3);
    expect(fetched.every((u) => u.startsWith('https://morph.test/quickjs/'))).toBe(true);
    // Nothing was taken away while the files could still be needed.
    expect(typeof scope['fetch']).toBe('function');
  });

  it('never runs code when something cannot be removed from the worker, and stays failed', async () => {
    status = 200;
    fetched.length = 0;
    expect(await send({ op: 'run', source: '1', stdin: '', files: [], limitMs: 0 })).toMatchObject({ type: 'error', kind: 'load_failed' });
    expect(scope['fetch']).toBeUndefined();
    expect(scope['caches']).toBeUndefined();
    expect(await send({ op: 'init' })).toMatchObject({ type: 'error', kind: 'load_failed' });
    expect(fetched).toHaveLength(3);
  });
});
