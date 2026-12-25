import { beforeAll, describe, expect, it, vi } from 'vitest';
import { NOTES_RATE, NotesOrt, NotesSession, loadNotesSession, trackPitch } from './notes-engine';
import { NOTES_MODEL } from './notes-model';
import { DetectedNote, segmentNotes } from './notes-segment';

const HOP = 256;
class Tensor { constructor(readonly type: string, readonly data: Float32Array, readonly dims: number[]) {} }
const fakeOrt = { Tensor } as unknown as NotesOrt;
/** Answers with the first sample of every frame as its "pitch", so a test sees which frame of the sound each result came from. */
function fakeSession() {
  const run = vi.fn(async (feeds: Record<string, unknown>) => {
    const audio = (feeds['audio'] as Tensor).data;
    const n = Math.floor(audio.length / HOP);
    return { pitch: { data: Float32Array.from({ length: n }, (_, i) => audio[i * HOP]) }, confidence: { data: new Float32Array(n).fill(0.9) } };
  });
  return { run };
}

describe('trackPitch with a stand-in for the model', () => {
  it('joins the windows without losing, repeating or shifting a frame', async () => {
    const frames = 1875 * 2 + 300;
    const x = new Float32Array(frames * HOP).fill(0.5);
    for (let f = 0; f < frames; f++) x[f * HOP] = (f + 1) / frames;
    const session = fakeSession();
    const seen: number[] = [];
    const t = await trackPitch(fakeOrt, session, x, (p) => seen.push(p));
    expect(session.run).toHaveBeenCalledTimes(3);
    expect(t.pitch).toHaveLength(frames);
    expect(Array.from(t.pitch).every((v, f) => v === Math.fround((f + 1) / frames))).toBe(true);
    expect(seen).toHaveLength(3);
    expect(seen[2]).toBe(1);
    // 11 frames before and 10 after each window.
    expect(session.run.mock.calls.map(([feeds]) => (feeds['audio'] as Tensor).data.length / HOP)).toEqual([1885, 1896, 311]);
  });
  it('trusts nothing in silent frames and does not start the model for silence', async () => {
    const x = new Float32Array(20 * HOP);
    x.fill(0.3, 10 * HOP);
    const t = await trackPitch(fakeOrt, fakeSession(), x);
    expect(Array.from(t.conf, (c) => c > 0)).toEqual(Array.from({ length: 20 }, (_, i) => i >= 10));
    expect(t.db[2]).toBeLessThan(-100);
    expect(t.db[15]).toBeCloseTo(20 * Math.log10(0.3), 1);
    const session = fakeSession();
    expect(segmentNotes(await trackPitch(fakeOrt, session, new Float32Array(5000).fill(0.0005)))).toEqual([]);
    expect(session.run).not.toHaveBeenCalled();
  });
  it('makes a very quiet recording louder first, and takes sound shorter than one frame', async () => {
    const quiet = new Float32Array(4 * HOP).fill(0.01);
    await trackPitch(fakeOrt, fakeSession(), quiet);
    expect(quiet[0]).toBeCloseTo(0.5);
    const tiny: NotesSession = { run: async () => ({ pitch: { data: [220] }, confidence: { data: [0.9] } }) };
    expect((await trackPitch(fakeOrt, tiny, new Float32Array(100).fill(0.2))).pitch).toHaveLength(1);
  });
  it('fails when the model answers with too little', async () => {
    const bad: NotesSession = { run: async () => ({ pitch: { data: [1] }, confidence: { data: [1] } }) };
    await expect(trackPitch(fakeOrt, bad, new Float32Array(10 * HOP).fill(0.2))).rejects.toThrow();
  });
});

/** A plucked tone with overtones: synthetic, so this only proves that the model runs and is fed correctly. */
function play(notes: DetectedNote[], seconds: number): Float32Array {
  const x = new Float32Array(seconds * NOTES_RATE);
  for (const n of notes) {
    const f = 440 * 2 ** ((n.midi - 69) / 12);
    for (let i = Math.round(n.start * NOTES_RATE); i < n.end * NOTES_RATE; i++) {
      const t = i / NOTES_RATE - n.start;
      const env = Math.min(1, t / 0.01, (n.end - n.start - t) / 0.02) * Math.exp(-1.5 * t);
      x[i] = 0.3 * env * [1, 0.5, 0.33, 0.2, 0.1].reduce((s, a, k) => s + a * Math.sin(2 * Math.PI * f * (k + 1) * t), 0);
    }
  }
  return x;
}

describe('the real model (only where deploy/fetch-models.sh put it into web/public/models)', () => {
  let ort: (NotesOrt & { env: { wasm: Record<string, unknown> } }) | null = null;
  let model: Uint8Array | null = null;
  beforeAll(async () => {
    const node = 'node:fs';
    const fs = (await import(/* @vite-ignore */ node)) as { existsSync(p: string): boolean; readFileSync(p: string): Uint8Array };
    const file = `public/models/${NOTES_MODEL.folder}/${NOTES_MODEL.file}`;
    if (!fs.existsSync(file)) return;
    model = new Uint8Array(fs.readFileSync(file));
    const dist = `${(globalThis as unknown as { process: { cwd(): string } }).process.cwd()}/node_modules/onnxruntime-web/dist/`;
    ort = (await import(/* @vite-ignore */ `file://${dist}ort.wasm.mjs`)) as typeof ort;
    ort!.env.wasm['numThreads'] = 1;
    ort!.env.wasm['wasmPaths'] = dist;
  });
  it('writes down a scale', async (ctx) => {
    if (!ort || !model) return ctx.skip();
    const scale = [60, 62, 64, 65, 67, 69, 71, 72].map((midi, i) => ({ midi, start: 0.3 + i * 0.5, end: 0.75 + i * 0.5 }));
    const notes = segmentNotes(await trackPitch(ort, await loadNotesSession(ort, model), play(scale, 5)));
    expect(notes.map((n) => n.midi)).toEqual(scale.map((n) => n.midi));
    notes.forEach((n, i) => expect(Math.abs(n.start - scale[i].start)).toBeLessThan(0.06));
  }, 30000);
});
