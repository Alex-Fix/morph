import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notesErrorText } from './notes-errors';
import { decodeForPiano as decodeWith } from './piano-decode';

const probe = vi.fn<() => Promise<number | null>>();
const decodeForPiano = (file: File, start: number | null, end: number | null) => decodeWith(file, start, end, undefined, probe);

const LONG = /too long to open here.*40 minutes/;
describe('decodeForPiano', () => {
  let sound: { channels: Float32Array[]; rate: number; length?: number };
  const decode = vi.fn();
  const file = (bytes = 100) => { const f = new File(['x'], 'a.wav'); Object.defineProperty(f, 'size', { value: bytes }); f.arrayBuffer = async () => new ArrayBuffer(1); return f; };
  const constant = (v: number, seconds = 2, rate = 44100) => new Float32Array(seconds * rate).fill(v);

  beforeEach(() => {
    probe.mockResolvedValue(2);
    decode.mockImplementation(async () => ({ length: sound.length ?? sound.channels[0].length, numberOfChannels: sound.channels.length, sampleRate: sound.rate, getChannelData: (i: number) => sound.channels[i] }));
    vi.stubGlobal('OfflineAudioContext', class { decodeAudioData = decode; });
    decode.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives one or two channels at 44.1 kHz, only the selected part, in memory of their own', async () => {
    sound = { channels: [constant(0.5), constant(-0.5)], rate: 44100 };
    const r = await decodeForPiano(file(), 0.5, 1.5);
    expect(r.map((c) => [c.length, c[0]])).toEqual([[44100, 0.5], [44100, -0.5]]);
    expect(r[0].buffer.byteLength).toBe(44100 * 4);
    sound = { channels: [constant(0.25, 2, 48000)], rate: 48000 };
    expect((await decodeForPiano(file(), null, null)).map((c) => c.length)).toEqual([88200]);
  });
  it('mixes all channels of a surround recording', async () => {
    sound = { channels: [constant(0), constant(0), constant(0.8), constant(0.4)], rate: 44100 };
    const r = await decodeForPiano(file(), null, null);
    expect(r).toHaveLength(1);
    expect(r[0][100]).toBeCloseTo(0.3);
  });
  it('refuses what is too long before it is decoded, with the limit that counts here', async () => {
    probe.mockResolvedValue(3 * 3600);
    await expect(decodeForPiano(file(), 0, 10)).rejects.toThrow(LONG);
    probe.mockResolvedValue(60);
    await expect(decodeForPiano(file(400e6), 0, 10)).rejects.toThrow(LONG);
    probe.mockResolvedValue(null);
    const e = await decodeForPiano(file(150e6), 0, 10).catch((x: unknown) => x);
    expect(notesErrorText(e)).toMatch(LONG);
    expect(decode).not.toHaveBeenCalled();
  });
  it('says what is wrong when the sound turns out to be too large', async () => {
    probe.mockResolvedValue(null);
    sound = { channels: [constant(0), constant(0)], rate: 44100, length: 60 * 60 * 44100 };
    await expect(decodeForPiano(file(), 0, 10)).rejects.toThrow(LONG);
    sound = { channels: Array.from({ length: 6 }, () => constant(0)), rate: 44100, length: 20 * 60 * 44100 };
    await expect(decodeForPiano(file(), 0, 10)).rejects.toThrow(/too many channels/);
  });
  it('names an empty file and an empty part', async () => {
    await expect(decodeForPiano(file(0), null, null)).rejects.toThrow('This file is empty.');
    sound = { channels: [constant(0)], rate: 44100 };
    await expect(decodeForPiano(file(), 1.99, 2)).rejects.toThrow(/selected part is empty/);
  });
});
