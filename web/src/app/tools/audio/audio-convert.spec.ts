import { afterEach, describe, expect, it, vi } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { AudioEngine, convertAudio } from './audio-convert';
import { AudioJob } from './audio-format';

const job: AudioJob = { blob: new Blob(['x']), inputExt: 'wav', to: 'mp3', bitrate: 192, trim: { start: null, end: null }, copy: false, coreBaseUrl: 'https://morph.example/ffmpeg/1/' };

/** The real one does not run in Node. `load` answers only when told to, like the real wrapper when its worker cannot be fetched. */
function engine(load: () => Promise<boolean>) {
  const e = { on: vi.fn(), load: vi.fn(load), writeFile: vi.fn(async () => true), exec: vi.fn(async () => 0), readFile: vi.fn(async () => new Uint8Array([1, 2, 3])), terminate: vi.fn() };
  return { e, run: () => convertAudio(job, () => undefined, e as unknown as AudioEngine) };
}
const never = () => new Promise<boolean>(() => undefined);

describe('convertAudio', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['there is no connection', async () => { throw new TypeError('Failed to fetch'); }],
    ['the service worker answers 504', async () => new Response('', { status: 504 })],
  ])('fails at once instead of waiting for ever when the engine is not saved and %s', async (_when, get) => {
    vi.stubGlobal('fetch', vi.fn(get));
    const { e, run } = engine(never);
    await expect(run()).rejects.toMatchObject({ message: 'Could not load the audio engine.', kind: 'load_failed' });
    expect(e.load).not.toHaveBeenCalled();
    expect(e.terminate).toHaveBeenCalledTimes(1);
  });
  it('converts when the engine can be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')));
    const { e, run } = engine(async () => true);
    const r = await run();
    expect(r.blob.type).toBe('audio/mpeg');
    expect(r.blob.size).toBe(3);
    expect(e.terminate).toHaveBeenCalledTimes(1);
  });
  it('has its load error in every language', () => {
    // It reaches i18n.t through a variable, so keys.spec.ts cannot see it.
    for (const [code, d] of Object.entries(DICTS)) if (code !== 'en') expect(d!['Could not load the audio engine.'], code).toBeTruthy();
  });
});
