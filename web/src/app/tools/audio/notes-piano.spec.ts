import { describe, expect, it, vi } from 'vitest';
import { SampledPiano, attackOf } from './notes-piano';
import { FakeContext } from './notes-player.testing';
import { SAMPLES_FILE, SAMPLES_FOLDER, choose, readPack } from './piano-samples';

type Fs = { readFileSync(p: string, enc: string): string; readFileSync(p: string): Uint8Array<ArrayBuffer>; existsSync(p: string): boolean };
const node = 'node:fs';
const fs = (await import(/* @vite-ignore */ node)) as Fs;

/** Two notes (A4 and C5) in two layers; each "file" is one byte. */
function pack(): Uint8Array<ArrayBuffer> {
  const index = new TextEncoder().encode(JSON.stringify({ layers: [40, 100], samples: [[72, 0, 2, 1], [69, 0, 0, 1], [69, 1, 1, 1], [72, 1, 3, 1]] }));
  const all = new Uint8Array(4 + index.length + 4);
  new DataView(all.buffer).setUint32(0, index.length, true);
  all.set(index, 4);
  all.set([1, 2, 3, 4], 4 + index.length);
  return all;
}
const buffer = (id: number, silence = 0) => ({ id, sampleRate: 1000, length: 5000, duration: 5, getChannelData: () => Float32Array.from({ length: 5000 }, (_, i) => (i < silence ? 0.001 : 0.5)) }) as unknown as AudioBuffer;
const note = (midi: number, velocity = 100) => ({ midi, start: 0, end: 1, velocity });

describe('the piano sound', () => {
  it('agrees with deploy/models.sha256, deploy/fetch-models.sh and the notice that the licence asks for', () => {
    const lines = fs.readFileSync('../deploy/models.sha256', 'utf8').split('\n').filter((l) => l.includes('piano-samples-'));
    expect(lines).toEqual([`${SAMPLES_FILE.sha256}  ${SAMPLES_FILE.url.replace('/models/', '')}`]);
    const script = fs.readFileSync('../deploy/fetch-models.sh', 'utf8');
    expect(script).toContain(`[${SAMPLES_FOLDER}]=release:Alex-Fix/morph`);
    expect(script).toContain(`[${SAMPLES_FOLDER}]=${SAMPLES_FOLDER}`);
    expect(fs.readFileSync(`../deploy/notices/${SAMPLES_FOLDER}.txt`, 'utf8')).toMatch(/Alexander Holm[^]*changed it[^]*CC BY 3\.0[^]*Attribution 3\.0 Unported/);
    expect(SAMPLES_FILE.bytes).toBeLessThan(10e6);
  });
  it.skipIf(!fs.existsSync(`public${SAMPLES_FILE.url}`))('has every third note from A0 to C8 in four layers, and the right checksum', async () => {
    const bytes = new Uint8Array(fs.readFileSync(`public${SAMPLES_FILE.url}`));
    expect(bytes.length).toBe(SAMPLES_FILE.bytes);
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(sha).toBe(SAMPLES_FILE.sha256);
    const p = readPack(bytes);
    expect(p.layers).toEqual([40, 60, 92, 116]);
    expect(p.notes.map((n) => n.midi)).toEqual(Array.from({ length: 30 }, (_, i) => 21 + 3 * i));
    // Each file starts with an MP3 frame.
    for (const n of p.notes) { expect(n.files).toHaveLength(4); for (const f of n.files) expect([f[0], f[1] & 0xe0]).toEqual([0xff, 0xe0]); }
    for (let midi = 21; midi <= 108; midi++) expect(Math.abs(p.notes[choose(p, midi, 80).note].midi - midi)).toBeLessThanOrEqual(1);
  });
});

describe('choose', () => {
  const p = readPack(pack());
  it('reads the pack with its notes in order', () => {
    expect(p.notes.map((n) => [n.midi, ...n.files.map((f) => f[0])])).toEqual([[69, 1, 2], [72, 3, 4]]);
  });
  it('takes the nearest note and layer', () => {
    expect(choose(p, 70, 50)).toMatchObject({ note: 0, layer: 0 });
    expect(choose(p, 70, 50).speed).toBeCloseTo(2 ** (1 / 12));
    expect(choose(p, 71, 90)).toMatchObject({ note: 1, layer: 1 });
    expect(choose(p, 72, 90).speed).toBe(1);
  });
  it('is louder for a stronger key within a layer', () => {
    expect(choose(p, 69, 120).gain).toBeGreaterThan(choose(p, 69, 80).gain);
  });
});

describe('SampledPiano', () => {
  it('decodes only what the notes need, and only once', async () => {
    const decode = vi.fn(async (mp3: ArrayBuffer) => buffer(new Uint8Array(mp3)[0]));
    const piano = new SampledPiano(readPack(pack()), decode);
    await piano.prepare([note(69), note(70), note(69, 30)]);
    expect(decode.mock.calls.map(([b]) => new Uint8Array(b)[0]).sort()).toEqual([1, 2]);
    await piano.prepare([note(69), note(72)]);
    expect(decode).toHaveBeenCalledTimes(3);
  });
  async function play(n: ReturnType<typeof note>, at: { from: number; to: number; into: number }, silence = 0) {
    const piano = new SampledPiano(readPack(pack()), async (mp3) => buffer(new Uint8Array(mp3)[0], silence));
    await piano.prepare([n]);
    const ctx = new FakeContext();
    const silent = piano.voice(ctx.asContext(), {} as AudioNode, n, at);
    return Object.assign(ctx, { silent });
  }
  it('plays the recording from its attack and stops it with a damper', async () => {
    const ctx = await play(note(70), { from: 2, to: 3, into: 0 }, 50);
    expect(ctx.sources[0]).toMatchObject({ from: 2, to: 3.5 });
    expect(ctx.sources[0].offset).toBeCloseTo(0.046);
    expect(ctx.sources[0].speed).toBeCloseTo(2 ** (1 / 12));
    expect(ctx.gains[0].map((s) => [s[0], s[2]])).toEqual([['set', 2], ['target', 3]]);
  });
  it('goes on in the middle of a held note without a click, and leaves out one that has died away', async () => {
    const ctx = await play(note(69), { from: 0, to: 3, into: 2 });
    expect(ctx.sources[0].offset).toBeCloseTo(2);
    expect(ctx.gains[0][0]).toEqual(['set', 0, 0]);
    expect(ctx.gains[0][1][0]).toBe('ramp');
    expect((await play(note(69), { from: 0, to: 9, into: 6 })).sources).toHaveLength(0);
  });
  it('lets the highest strings ring: they have no damper', async () => {
    const ctx = await play(note(72), { from: 1, to: 1.2, into: 0 });
    expect(ctx.silent).toBeCloseTo(1.7);
    const high = await play(note(96), { from: 1, to: 1.2, into: 0 });
    expect(high.sources[0].to).toBe(Infinity);
    expect(high.silent).toBeCloseTo(1 + 5 / 4);
  });
  it('finds the attack after the silence that a decoder puts in front', () => {
    expect(attackOf(buffer(1, 30))).toBeCloseTo(0.026);
    expect(attackOf(buffer(1))).toBe(0);
  });
});
