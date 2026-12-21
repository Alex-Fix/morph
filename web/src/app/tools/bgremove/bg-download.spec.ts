import { describe, expect, it } from 'vitest';
import { downloadBytes } from './bg-download';
import { BgError } from './bg-model';

const body = (chunks: Uint8Array[], delayMs = 0) => new ReadableStream<Uint8Array>({
  async start(c) { for (const ch of chunks) { if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); c.enqueue(ch); } c.close(); },
});
const res = (chunks: Uint8Array[], init: ResponseInit = {}) => new Response(body(chunks), { status: 200, headers: { 'content-type': 'application/octet-stream' }, ...init });

describe('downloadBytes', () => {
  it('reads a file in pieces, reports progress and returns every byte', async () => {
    const seen: number[] = [];
    const out = await downloadBytes('/models/x', 6, { fetchFn: async () => res([Uint8Array.of(1, 2), Uint8Array.of(3, 4, 5, 6)]), onProgress: (n) => seen.push(n) });
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(seen).toEqual([2, 6]);
  });
  it('says "not installed" for a 404 and for a page served in place of the file', async () => {
    await expect(downloadBytes('/m', 1, { fetchFn: async () => new Response('no', { status: 404 }) })).rejects.toMatchObject({ failure: 'not-installed' });
    await expect(downloadBytes('/m', 1, { fetchFn: async () => res([Uint8Array.of(1)], { headers: { 'content-type': 'text/html' } }) })).rejects.toMatchObject({ failure: 'not-installed' });
  });
  it('says "interrupted" for a network error or a server error', async () => {
    await expect(downloadBytes('/m', 1, { fetchFn: async () => { throw new TypeError('Failed to fetch'); } })).rejects.toMatchObject({ failure: 'interrupted' });
    await expect(downloadBytes('/m', 1, { fetchFn: async () => new Response('x', { status: 503 }) })).rejects.toMatchObject({ failure: 'interrupted' });
  });
  it('says "corrupt" when the length is wrong, short or long', async () => {
    await expect(downloadBytes('/m', 5, { fetchFn: async () => res([Uint8Array.of(1, 2)]) })).rejects.toMatchObject({ failure: 'corrupt' });
    await expect(downloadBytes('/m', 1, { fetchFn: async () => res([Uint8Array.of(1, 2)]) })).rejects.toBeInstanceOf(BgError);
  });
  it('gives up when no data arrives for a while', async () => {
    const fetchFn = async (_u: string, init: RequestInit) => new Response(new ReadableStream<Uint8Array>({ start(c) { init.signal?.addEventListener('abort', () => c.error(new DOMException('x', 'AbortError'))); } }));
    await expect(downloadBytes('/m', 3, { fetchFn, stallMs: 20 })).rejects.toMatchObject({ failure: 'interrupted' });
  });
  it('stops when the visitor cancels', async () => {
    const ctrl = new AbortController();
    const fetchFn = async (_u: string, init: RequestInit) => new Response(new ReadableStream<Uint8Array>({ start(c) { init.signal?.addEventListener('abort', () => c.error(new DOMException('x', 'AbortError'))); } }));
    const p = downloadBytes('/m', 3, { fetchFn, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 10);
    await expect(p).rejects.not.toBeInstanceOf(BgError);
    await expect(downloadBytes('/m', 3, { fetchFn, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
