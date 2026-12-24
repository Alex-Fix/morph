import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFont } from './load-font';

const font = () => new Response(Uint8Array.from({ length: 2000 }, (_, i) => (i === 1 ? 1 : 0)));

describe('loadFont', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps a font for the next PDF', async () => {
    const get = vi.fn(async () => font());
    vi.stubGlobal('fetch', get);
    expect((await loadFont('https://x/a.ttf')).length).toBe(2000);
    await loadFont('https://x/a.ttf');
    expect(get).toHaveBeenCalledTimes(1);
  });
  it.each<[string, () => Promise<Response>]>([
    ['offline', async () => { throw new TypeError('Failed to fetch'); }],
    ['an error from the server', async () => new Response('', { status: 504 })],
    ['a page in place of the font', async () => new Response('<!doctype html>'.repeat(200))],
  ])('fails with a clear message (%s) and tries again the next time', async (name, answer) => {
    const get = vi.fn(answer);
    vi.stubGlobal('fetch', get);
    await expect(loadFont(`https://x/${name}`)).rejects.toMatchObject({ kind: 'assets', message: expect.stringContaining('Connect to the internet once') });
    get.mockImplementation(async () => font());
    expect((await loadFont(`https://x/${name}`)).length).toBe(2000);
  });
});
