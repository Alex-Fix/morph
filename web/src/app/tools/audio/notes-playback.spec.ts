import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLES_CACHE } from '../../core/offline/offline';
import { SampledPiano } from './notes-piano';
import { NOTES_PLAYER, NotesPlayback, PIANO_SOURCE } from './notes-playback';
import { PlayOptions, tone } from './notes-player';
import { SAMPLES_FILE } from './piano-samples';

const NOTES = [{ midi: 60, start: 1, end: 2, velocity: 76 }, { midi: 62, start: 2, end: 3, velocity: 76 }];
const flush = () => new Promise((r) => setTimeout(r));

describe('the source of the piano', () => {
  it('ends a download that stands still, and one that is cancelled', async () => {
    vi.useFakeTimers();
    let request!: AbortSignal;
    vi.stubGlobal('fetch', vi.fn((_u: string, o: RequestInit) => { request = o.signal!; return new Promise(() => undefined); }));
    vi.stubGlobal('caches', undefined);
    const source = TestBed.inject(PIANO_SOURCE);
    const failed = source.load(() => undefined, new AbortController().signal).catch((e) => e.kind);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await failed).toBe('interrupted');
    expect(request.aborted).toBe(true);
    const person = new AbortController();
    void source.load(() => undefined, person.signal).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(request.aborted).toBe(false);
    person.abort();
    expect(request.aborted).toBe(true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('works offline once the sound is saved: it is read from this browser, and nothing is requested', async () => {
    const index = new TextEncoder().encode(JSON.stringify({ layers: [92], samples: [[60, 0, 0, 1]] }));
    const bytes = new Uint8Array(SAMPLES_FILE.bytes);
    new DataView(bytes.buffer).setUint32(0, index.length, true);
    bytes.set(index, 4);
    const request = vi.fn(async () => { throw new TypeError('offline'); });
    const match = async (url: string) => (url === SAMPLES_FILE.url ? new Response(bytes) : undefined);
    vi.stubGlobal('fetch', request);
    vi.stubGlobal('caches', { match, open: async (name: string) => ({ match: async (url: string) => (name === SAMPLES_CACHE ? match(url) : undefined) }) });
    // The checksum of these made-up bytes is taken for that of the real file.
    const digest = vi.spyOn(crypto.subtle, 'digest').mockResolvedValue(Uint8Array.from(SAMPLES_FILE.sha256.match(/../g)!, (h) => parseInt(h, 16)).buffer);
    try {
      const source = TestBed.inject(PIANO_SOURCE);
      expect(await source.saved()).toBe(true);
      await expect(source.load(() => undefined, new AbortController().signal)).resolves.toBeInstanceOf(SampledPiano);
      expect(request).not.toHaveBeenCalled();
    } finally {
      digest.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe('NotesPlayback', () => {
  const piano = { prepare: vi.fn(async () => undefined), voice: vi.fn() };
  const source = { saved: vi.fn(async () => false), load: vi.fn<(onBytes: (n: number) => void, signal: AbortSignal) => Promise<SampledPiano>>() };
  let done!: () => void;
  let fail!: () => void;
  let at!: (s: number | null) => void;
  const played: PlayOptions[] = [];
  /** The clock of the sound, which goes on when the screen does not. */
  let clock: number | null = null;
  const tell = (s: number | null) => { clock = s; at(s); };
  const player = { now: () => clock, wake: vi.fn(), play: vi.fn((_n: unknown, o: PlayOptions) => { played.push(o); tell(o.from ?? 0.9); }), stop: vi.fn(() => tell(null)), dispose: vi.fn() };
  let playback: NotesPlayback;

  beforeEach(() => {
    vi.clearAllMocks();
    played.length = 0;
    clock = null;
    source.saved.mockResolvedValue(false);
    piano.prepare.mockResolvedValue(undefined);
    source.load.mockImplementation((_b, signal) => new Promise((resolve, reject) => { done = () => resolve(piano as unknown as SampledPiano); fail = () => reject(new Error('x')); signal.addEventListener('abort', fail); }));
    TestBed.configureTestingModule({ providers: [NotesPlayback, { provide: PIANO_SOURCE, useValue: source }, { provide: NOTES_PLAYER, useValue: (f: typeof at) => { at = f; return player; } }] });
    playback = TestBed.inject(NotesPlayback);
  });
  afterEach(() => { delete (navigator as unknown as Record<string, unknown>)['connection']; });

  it('plays a tone while the piano is downloaded, then goes on with the piano from the same place', async () => {
    void playback.play({ notes: NOTES, rate: 1 });
    expect(player.wake).toHaveBeenCalled(); // before anything is waited for, or browsers keep it silent
    await flush();
    expect(playback.sound()).toBe('loading');
    expect(played).toHaveLength(1);
    expect(played[0].voice).toBe(tone);
    source.load.mock.calls[0][0](500);
    expect(playback.bytes()).toBe(500);
    clock = 1.7; // a hidden tab: onPosition says nothing
    done();
    await flush();
    expect(playback.sound()).toBe('ready');
    expect(played[1].voice).toBe(piano.voice);
    expect(played[1].from).toBe(1.7);
    playback.stop();
    await playback.play({ notes: NOTES, rate: 1 }, 2);
    expect(source.load).toHaveBeenCalledTimes(1);
    expect(played[2]).toMatchObject({ from: 2, voice: piano.voice });
  });
  it('waits for a saved piano instead of starting with the tone', async () => {
    source.saved.mockResolvedValue(true);
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    expect(played).toHaveLength(0);
    expect(playback.playing()).toBe(true);
    done();
    await flush();
    expect(played.map((o) => o.voice)).toEqual([piano.voice]);
  });
  it('stays silent when it was stopped before the piano was ready', async () => {
    source.saved.mockResolvedValue(true);
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    playback.stop();
    done();
    await flush();
    expect(played).toHaveLength(0);
    expect(playback.playing()).toBe(false);
    expect(playback.sound()).toBe('ready');
  });
  it('does not download again after Cancel until it is asked to', async () => {
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    playback.cancelLoad();
    await flush();
    expect(playback.sound()).toBe('off');
    expect(source.load.mock.calls[0][1].aborted).toBe(true);
    expect(playback.playing()).toBe(true);
    await playback.play({ notes: NOTES, rate: 1 });
    expect(source.load).toHaveBeenCalledTimes(1);
    void playback.load();
    done();
    await flush();
    expect(playback.sound()).toBe('ready');
  });
  it('plays the tone when the download fails, and tries again with the next play', async () => {
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    fail();
    await flush();
    expect(playback.sound()).toBe('failed');
    expect(playback.playing()).toBe(true);
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    expect(source.load).toHaveBeenCalledTimes(2);
  });
  it('plays the tone when the recordings cannot be decoded', async () => {
    source.saved.mockResolvedValue(true);
    piano.prepare.mockRejectedValue(new Error('x'));
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    done();
    await flush();
    expect(played.map((o) => o.voice)).toEqual([tone]);
    expect(playback.sound()).toBe('failed');
  });
  it('asks a person who saves data first', async () => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
    await playback.play({ notes: NOTES, rate: 1 });
    expect(source.load).not.toHaveBeenCalled();
    expect(playback.sound()).toBe('off');
    expect(played).toHaveLength(1);
  });
  it('uses new settings at once, from the same place, and only while it plays', async () => {
    await playback.play({ notes: NOTES, rate: 1 });
    clock = 2.2;
    playback.change({ notes: NOTES, rate: 2 });
    await flush();
    expect(played.at(-1)).toMatchObject({ from: 2.2, rate: 2 });
    playback.stop();
    playback.change({ notes: NOTES, rate: 3 });
    await flush();
    expect(played).toHaveLength(2);
  });
  it('starts with the settings that were changed while the recordings were decoded', async () => {
    source.saved.mockResolvedValue(true);
    let ready!: () => void;
    piano.prepare.mockReturnValueOnce(new Promise((r) => (ready = () => r(undefined))));
    void playback.play({ notes: NOTES, rate: 1 });
    await flush();
    done();
    await flush();
    playback.change({ notes: NOTES, rate: 2 });
    ready();
    await flush();
    expect(played.map((o) => o.rate)).toEqual([2]);
    expect(playback.playing()).toBe(true);
  });
  it('stays silent when the notes ended while the recordings were decoded', async () => {
    let ready!: () => void;
    await playback.play({ notes: NOTES, rate: 1 });
    piano.prepare.mockReturnValueOnce(new Promise((r) => (ready = () => r(undefined))));
    done();
    await flush();
    tell(null);
    ready();
    await flush();
    expect(played).toHaveLength(1);
    expect(playback.playing()).toBe(false);
    expect(playback.sound()).toBe('ready');
  });
  it('pauses with the place kept, and goes on from there with the settings of that moment', async () => {
    await playback.play({ notes: NOTES, rate: 1 });
    clock = 1.8;
    playback.pause();
    expect(playback.playing()).toBe(false);
    expect(playback.position()).toBe(1.8);
    playback.change({ notes: NOTES, rate: 2 });
    expect(played).toHaveLength(1);
    await playback.play({ notes: NOTES, rate: 2 });
    expect(played[1]).toMatchObject({ from: 1.8, rate: 2 });
  });
  it('goes to another place, playing or not', async () => {
    const plan = { notes: NOTES, rate: 0.5 };
    playback.seek(plan, 2);
    expect(playback.position()).toBe(2);
    expect(played).toHaveLength(0);
    await playback.play(plan);
    expect(played[0]).toMatchObject({ from: 2, rate: 0.5 });
    playback.seek(plan, 1);
    expect(playback.playing()).toBe(true);
    await flush();
    expect(played[1].from).toBe(1);
  });
  it('is back at the start after a stop and after the last note', async () => {
    await playback.play({ notes: NOTES, rate: 1 }, 2);
    playback.stop();
    expect(playback.position()).toBeNull();
    await playback.play({ notes: NOTES, rate: 1 }, 2);
    tell(null);
    expect(playback.position()).toBeNull();
    await playback.play({ notes: NOTES, rate: 1 });
    expect(played.at(-1)!.from).toBeUndefined();
  });
  it('marks the place while the sound is still on its way, and keeps it when it is paused then', async () => {
    source.saved.mockResolvedValue(true);
    void playback.play({ notes: NOTES, rate: 1 }, 2);
    expect(playback.position()).toBe(2);
    await flush();
    playback.pause();
    done();
    await flush();
    expect(played).toHaveLength(0);
    expect(playback.position()).toBe(2);
  });
  it('hands on what is repeated', async () => {
    const loop = { start: 1, end: 2, from: 1, to: 2 };
    await playback.play({ notes: NOTES, rate: 1, loop });
    expect(played[0].loop).toBe(loop);
  });
  it('plays one voice louder than chords while it has only the tone', async () => {
    await playback.play({ notes: NOTES, rate: 1 });
    await playback.play({ notes: [{ ...NOTES[0], end: 3 }, NOTES[1]], rate: 1 });
    expect(played[0].level).toBeGreaterThan(played[1].level);
  });
  it('takes over from where the sound is when the tab was hidden and the screen stood still', async () => {
    await playback.play({ notes: NOTES, rate: 1 });
    clock = 2.4; // the screen was not told about this place
    done();
    await flush();
    expect(played).toHaveLength(2);
    expect(played[1].from).toBe(2.4);
    expect(played[1].voice).toBe(piano.voice);
  });
});
