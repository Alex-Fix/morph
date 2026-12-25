import { FFmpeg } from '@ffmpeg/ffmpeg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFfmpeg } from './ffmpeg-load';

const load = vi.fn(async () => true);
const engine = { load } as unknown as FFmpeg;

describe('loadFfmpeg', () => {
  afterEach(() => { vi.unstubAllGlobals(); load.mockClear(); });

  it('loads the engine from the given folder', async () => {
    const get = vi.fn(async (_url: string) => new Response('x'));
    vi.stubGlobal('fetch', get);
    await loadFfmpeg(engine, 'https://morph.example/ffmpeg/1', 'No engine.');
    expect(load).toHaveBeenCalledWith({ classWorkerURL: 'https://morph.example/ffmpeg/1/worker-2/worker.js', coreURL: 'https://morph.example/ffmpeg/1/ffmpeg-core.js', wasmURL: 'https://morph.example/ffmpeg/1/ffmpeg-core.wasm' });
    for (const [url] of get.mock.calls) expect(url).toMatch(/^https:\/\/morph\.example\/ffmpeg\/1\/worker-2\//);
  });
  it('fails at once instead of waiting for ever when the worker files are missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(loadFfmpeg(engine, '/ffmpeg/1/', 'No engine.')).rejects.toMatchObject({ message: 'No engine.', kind: 'load_failed' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 504 })));
    await expect(loadFfmpeg(engine, '/ffmpeg/1/', 'No engine.')).rejects.toMatchObject({ message: 'No engine.', kind: 'load_failed' });
    expect(load).not.toHaveBeenCalled();
  });
});
