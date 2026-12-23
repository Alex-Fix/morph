import { afterEach, describe, expect, it, vi } from 'vitest';
import { VideoEngine, convertVideo } from './video-convert';
import { VideoJob } from './video-format';

const job: VideoJob = { blob: new Blob(['x']), inputExt: 'mov', to: 'mp4', coreBaseUrl: 'https://morph.example/ffmpeg/1/' };

/** The real one does not run in Node. */
function engine(load: () => Promise<boolean>) {
  const e = { on: vi.fn(), load: vi.fn(load), writeFile: vi.fn(async () => true), exec: vi.fn(async () => 0), readFile: vi.fn(async () => new Uint8Array([1, 2, 3])), terminate: vi.fn() };
  return { e, run: () => convertVideo(job, () => undefined, e as unknown as VideoEngine) };
}

describe('convertVideo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stops the engine when its files are missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const { e, run } = engine(async () => true);
    await expect(run()).rejects.toMatchObject({ message: 'Could not load the video engine.', kind: 'load_failed' });
    expect(e.load).not.toHaveBeenCalled();
    expect(e.terminate).toHaveBeenCalledTimes(1);
  });
  it('stops the engine when it fails to start', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')));
    const { e, run } = engine(async () => { throw new Error('no wasm'); });
    await expect(run()).rejects.toMatchObject({ message: 'Could not load the video engine.', kind: 'load_failed' });
    expect(e.writeFile).not.toHaveBeenCalled();
    expect(e.terminate).toHaveBeenCalledTimes(1);
  });
  it('converts, then stops the engine', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')));
    const { e, run } = engine(async () => true);
    const r = await run();
    expect(r.blob.type).toBe('video/mp4');
    expect(r.blob.size).toBe(3);
    expect(e.terminate).toHaveBeenCalledTimes(1);
  });
});
