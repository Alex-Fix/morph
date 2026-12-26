import { describe, expect, it } from 'vitest';
import { BEATS_RATE, BEAT_FRAMES, halve, logMel, trackBeats } from './piano-beats';
import { fft } from './piano-fft';
import { threadCount } from './piano-job';
import { PIANO_BYTES, PIANO_FILES, PIANO_FOLDER } from './piano-model';
import { CONTEXT, FRAMES, MELS, PIANO_RATE, SYMBOL_COUNT, TranskunModel, WINDOWS, bestSpans, createFeatures, meanOf, transcribe } from './piano-transkun';

type Fs = { readFileSync(p: string, enc: string): string };
const node = 'node:fs';
const fs = (await import(/* @vite-ignore */ node)) as Fs;

describe('the piano models', () => {
  it('agree with deploy/models.sha256, deploy/fetch-models.sh and the notice', () => {
    const lines = fs.readFileSync('../deploy/models.sha256', 'utf8').split('\n').filter((l) => l.includes('piano-models-'));
    expect(lines.sort()).toEqual(Object.values(PIANO_FILES).map((f) => `${f.sha256}  ${f.url.replace('/models/', '')}`).sort());
    const script = fs.readFileSync('../deploy/fetch-models.sh', 'utf8');
    expect(script).toContain(`[${PIANO_FOLDER}]=release:Alex-Fix/morph`);
    expect(script).toContain(`[${PIANO_FOLDER}]=${PIANO_FOLDER}`);
    expect(fs.readFileSync(`../deploy/notices/${PIANO_FOLDER}.txt`, 'utf8')).toMatch(/Yujia Yan[^]*JKU Linz/);
    expect(PIANO_BYTES).toBeLessThan(75e6);
  });
});

it('uses one thread on a page that is not isolated, and never more than four', () => {
  expect([threadCount(false, 16), threadCount(true, 1), threadCount(true, 2), threadCount(true, 6), threadCount(true, 32)]).toEqual([1, 1, 1, 3, 4]);
});

it('fft finds the frequency of a wave', () => {
  const re = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / 64));
  const im = new Float32Array(64);
  fft(64)(re, im);
  expect(re[5]).toBeCloseTo(32, 3);
  expect(re[59]).toBeCloseTo(32, 3);
  expect(Math.hypot(re[6], im[6])).toBeLessThan(1e-3);
});

describe('Transkun', () => {
  it('picks the spans with the best total that do not overlap', () => {
    const T = 6;
    const scores = new Float32Array(T * T).fill(-5);
    const set = (b: number, e: number, v: number) => { scores[e * T + b] = v; };
    set(0, 3, 4); set(3, 5, 3); set(0, 5, 6); set(2, 2, 1);
    expect(bestSpans(scores, T, 1, 0, 0)).toEqual([[0, 3], [3, 5]]);
    set(0, 5, 9);
    expect(bestSpans(scores, T, 1, 0, 0)).toEqual([[0, 5]]);
    expect(bestSpans(scores, T, 1, 0, 4)).toEqual([]);
  });
  it('has a mean between 0 and 1 for every logit', () => {
    expect(meanOf(0)).toBe(0.5);
    expect(meanOf(3)).toBeCloseTo(1 - meanOf(-3), 9);
    for (const x of [-800, -40, -5, -1e-4, 1e-4, 5, 40, 800]) { expect(meanOf(x)).toBeGreaterThanOrEqual(0); expect(meanOf(x)).toBeLessThanOrEqual(1); }
  });

  /** Two notes and a pedal press, as the model would see them in each part. */
  const played = [{ symbol: 2 + 60 - 21, start: 1, end: 3 }, { symbol: 2 + 64 - 21, start: 5, end: 11 }, { symbol: 0, start: 0.5, end: 4 }];
  const FRAME = 1024 / PIANO_RATE;
  function fake(): { model: TranskunModel; parts: () => number } {
    let part = 0;
    return {
      parts: () => part,
      model: {
        run: async (features) => {
          expect(features).toHaveLength(FRAMES * MELS * WINDOWS);
          const from = part++ * (Math.ceil((8 * PIANO_RATE) / 1024) * 1024) / PIANO_RATE - 8;
          const scores = new Float32Array(FRAMES * FRAMES * SYMBOL_COUNT).fill(-1);
          for (const p of played) {
            const a = Math.max(0, Math.round((p.start - from) / FRAME));
            const b = Math.min(FRAMES - 1, Math.round((p.end - from) / FRAME));
            if (b > a) scores[(b * FRAMES + a) * SYMBOL_COUNT + p.symbol] = 9;
          }
          return { scores, context: new Float32Array(SYMBOL_COUNT * FRAMES * CONTEXT) };
        },
        // Velocity 70, no shift between frames. A span at the edge of a part goes on outside it.
        heads: async (_rows, n) => ({ velocity: Float32Array.from({ length: n * 128 }, (_, i) => (i % 128 === 70 ? 1 : 0)), times: Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 < 2 ? 0 : -1)) }),
      },
    };
  }
  it('joins the overlapping parts into whole notes', async () => {
    const { model, parts } = fake();
    const seen: number[] = [];
    const features = () => new Float32Array(FRAMES * MELS * WINDOWS);
    const r = await transcribe([new Float32Array(20 * PIANO_RATE)], features, model, (f) => seen.push(f));
    expect(parts()).toBe(5);
    expect(seen[seen.length - 1]).toBe(1);
    expect(r.notes.map((n) => [n.midi, n.velocity])).toEqual([[60, 70], [64, 70]]);
    for (const [i, p] of [played[0], played[1]].entries()) { expect(r.notes[i].start).toBeCloseTo(p.start, 1); expect(r.notes[i].end).toBeCloseTo(p.end, 1); }
    expect(r.pedals).toHaveLength(1);
    expect(r.pedals[0].end).toBeCloseTo(4, 1);
  });
  it('gives the same picture for the same sound at another level', () => {
    const mel = new Float32Array(2049 * MELS);
    for (let m = 0; m < MELS; m++) mel[(m * 8 + 4) * MELS + m] = 1;
    const features = createFeatures(mel, new Float32Array(WINDOWS * 4096).fill(1));
    const wave = (level: number) => Float32Array.from({ length: 16 * PIANO_RATE }, (_, i) => level * Math.sin((2 * Math.PI * 440 * i) / PIANO_RATE));
    const loud = features([wave(0.8), wave(0.8)]);
    const quiet = features([wave(0.1)]);
    for (let i = 0; i < loud.length; i += 997) expect(quiet[i]).toBeCloseTo(loud[i], 2);
    expect(features([new Float32Array(16 * PIANO_RATE)]).every(Number.isFinite)).toBe(true);
  }, 60_000);
});

describe('Beat This!', () => {
  it('halves the sample rate and drops what does not fit in it', () => {
    const wave = (hz: number) => Float32Array.from({ length: 8820 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 44100));
    const top = (x: Float32Array) => x.slice(100, -100).reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    expect(halve(wave(440))).toHaveLength(4410);
    expect(top(halve(wave(440)))).toBeCloseTo(1, 1);
    expect(top(halve(wave(17000)))).toBeLessThan(0.02);
  });
  it('covers every frame of a long recording, 50 a second', async () => {
    const x = new Float32Array(70 * BEATS_RATE);
    const mel = new Float32Array(513 * 128).fill(0.01);
    expect(logMel(x.subarray(0, 4410), mel)).toHaveLength(11 * 128);
    const runs: number[] = [];
    const r = await trackBeats(x, mel, async (p) => { runs.push(p.length); return { beat: new Float32Array(BEAT_FRAMES).fill(2), downbeat: new Float32Array(BEAT_FRAMES).fill(-2) }; });
    expect(runs).toEqual(new Array(3).fill(BEAT_FRAMES * 128));
    expect(r.beat).toHaveLength(3501);
    expect(Math.min(...r.beat)).toBeCloseTo(0.88, 2);
    expect(Math.max(...r.downbeat)).toBeCloseTo(0.12, 2);
  });
  it('takes what is not a number as no beat', async () => {
    const odd = new Float32Array(BEAT_FRAMES).fill(1);
    odd.set([NaN, Infinity, -Infinity], 10);
    const r = await trackBeats(new Float32Array(BEATS_RATE), new Float32Array(513 * 128), async () => ({ beat: odd, downbeat: odd.slice().fill(NaN) }));
    expect(Array.from(r.beat.slice(4, 8), (v) => Math.round(v * 100) / 100)).toEqual([0, 0, 0, 0.73]);
    expect(r.beat.every(Number.isFinite)).toBe(true);
    expect(r.downbeat.every((v) => v === 0)).toBe(true);
  });
});
