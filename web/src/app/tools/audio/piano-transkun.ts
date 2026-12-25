/*
 * Runs Transkun V2: the analysis of the sound, the best set of notes from the model's scores, and the joining of the 16 s parts.
 * A port of transkun 2.0.1 (ModelTransformer.py, Util.py and its CRF), Copyright (c) 2021 Yujia Yan, MIT licence (/licences/piano.txt).
 */
import { fft, melBands } from './piano-fft';
import { PedalPress, PianoNote } from './piano-notes';

/** Samples per second that the model reads. */
export const PIANO_RATE = 44100;
const HOP = 1024;
const WINDOW = 4096;
const BINS = WINDOW / 2 + 1;
export const MELS = 229;
/** Six windows of different length, side by side. */
export const WINDOWS = 6;
const PART = 16 * PIANO_RATE;
const PAD = 8 * PIANO_RATE;
const STEP = Math.ceil((8 * PIANO_RATE) / HOP) * HOP;
export const FRAMES = Math.ceil(PART / HOP) + 1;
const PEDAL = -64;
const SOFT_PEDAL = -67;
const SYMBOLS = [PEDAL, SOFT_PEDAL, ...Array.from({ length: 88 }, (_, i) => 21 + i)];
export const SYMBOL_COUNT = SYMBOLS.length;
export const CONTEXT = 256;
const EPS = 1e-5;

export interface TranskunModel {
  /** Features of one part ([1, FRAMES, MELS, WINDOWS]) to scores ([end, begin, symbol]) and context ([symbol, frame, CONTEXT]). */
  run(features: Float32Array): Promise<{ scores: Float32Array; context: Float32Array }>;
  /** `n` rows of three contexts to 128 velocities and 4 values (times between frames, and whether the ends are in this part). */
  heads(rows: Float32Array, n: number): Promise<{ velocity: Float32Array; times: Float32Array }>;
}

/** `mel` is [2049, 229] and `windows` [6, 4096]. The result turns one part (one or two channels of `PART` samples) into features. */
export function createFeatures(mel: Float32Array, windows: Float32Array): (channels: readonly Float32Array[]) => Float32Array {
  const run = fft(WINDOW);
  const bands = melBands(mel, BINS, MELS);
  const re = new Float32Array(WINDOW);
  const im = new Float32Array(WINDOW);
  const power = new Float32Array(BINS);
  const logEps = Math.log(EPS);
  return (channels) => {
    const count = channels.length;
    const at = (c: number, i: number) => (i >= 0 && i < PART ? channels[c][i] : 0);
    let sum = 0;
    let squares = 0;
    for (let c = 0; c < count; c++) for (let t = 0; t < FRAMES; t++) for (let i = 0; i < WINDOW; i++) { const v = at(c, t * HOP - WINDOW / 2 + i); sum += v; squares += v * v; }
    const total = count * FRAMES * WINDOW;
    const mean = sum / total;
    const std = Math.sqrt(Math.max(0, (squares - total * mean * mean) / (total - 1))) + 1e-8;
    const out = new Float32Array(FRAMES * MELS * WINDOWS);
    const scale = 1 / WINDOW / count;
    for (let t = 0; t < FRAMES; t++) for (let w = 0; w < WINDOWS; w++) {
      power.fill(0);
      // Two real channels share one complex FFT.
      for (let c = 0; c < count; c += 2) {
        const two = c + 1 < count;
        for (let i = 0; i < WINDOW; i++) {
          const s = t * HOP - WINDOW / 2 + i;
          const k = windows[w * WINDOW + i] / std;
          re[i] = (at(c, s) - mean) * k;
          im[i] = two ? (at(c + 1, s) - mean) * k : 0;
        }
        run(re, im);
        for (let k = 0; k < BINS; k++) { const j = (WINDOW - k) % WINDOW; power[k] += (re[k] * re[k] + im[k] * im[k] + re[j] * re[j] + im[j] * im[j]) / 2; }
      }
      for (let m = 0; m < MELS; m++) {
        const { from, weights } = bands[m];
        let e = 0;
        for (let k = 0; k < weights.length; k++) e += power[from + k] * weights[k];
        out[(t * MELS + m) * WINDOWS + w] = (Math.log(e * scale + EPS) - logEps) / -logEps;
      }
    }
    return out;
  };
}

/** The best set of spans that do not overlap for one symbol, from frame `start` on. `scores` is [end, begin, symbol]. */
export function bestSpans(scores: Float32Array, frames: number, symbols: number, symbol: number, start: number): [begin: number, end: number][] {
  const best = new Float64Array(frames);
  const to = new Int32Array(frames);
  const at = (end: number, begin: number) => scores[(end * frames + begin) * symbols + symbol];
  best[frames - 1] = Math.max(0, at(frames - 1, frames - 1));
  for (let b = frames - 2; b >= 0; b--) {
    let top = best[b + 1];
    let end = -1;
    for (let e = b + 1; e < frames; e++) { const v = best[e] + at(e, b); if (v > top) { top = v; end = e; } }
    to[b] = end;
    best[b] = top + Math.max(0, at(b, b));
  }
  const spans: [number, number][] = [];
  let i = start;
  while (i < frames - 1) {
    if (at(i, i) > 0) spans.push([i, i]);
    if (to[i] < 0) i++;
    else { spans.push([i, to[i]]); i = to[i]; }
  }
  if (at(frames - 1, frames - 1) > 0) spans.push([frames - 1, frames - 1]);
  return spans;
}

/** The mean of a continuous Bernoulli distribution with this logit. */
export function meanOf(logit: number): number {
  const p = 1 / (1 + Math.exp(-logit));
  if (Math.abs(p - 0.5) < 1e-3) return 0.5 + (p - 0.5) / 3;
  // For a very sure model `p` rounds to 0 or 1, where the formula has no value; the mean goes to `p` there.
  if (p < 1e-12 || p > 1 - 1e-12) return p;
  return p / (2 * p - 1) + 1 / (2 * Math.atanh(1 - 2 * p));
}
/** The part of a frame that a time lies off its frame. */
const offset = (logit: number) => Math.max(-0.5, Math.min(0.5, (meanOf(logit) - 0.5) / 0.99));

interface Span { start: number; end: number; symbol: number; velocity: number; begins: boolean; ends: boolean }

/** `audio`: one or two channels at 44.1 kHz. `progress` gets 0 to 1 after every part. */
export async function transcribe(audio: readonly Float32Array[], features: (channels: readonly Float32Array[]) => Float32Array, model: TranskunModel, progress: (fraction: number) => void = () => undefined): Promise<{ notes: PianoNote[]; pedals: PedalPress[] }> {
  const length = audio[0].length;
  const total = length + 2 * PAD;
  const found = new Map<number, Span[]>();
  let from: number[] = new Array<number>(SYMBOL_COUNT).fill(Math.floor(PAD / HOP));
  const seconds = HOP / PIANO_RATE;
  for (let i = 0; i < total; i += STEP) {
    const at = i - PAD;
    const part = audio.map((c) => { const s = new Float32Array(PART); const a = Math.max(0, at); const b = Math.min(length, at + PART); if (b > a) s.set(c.subarray(a, b), a - at); return s; });
    const { scores, context } = await model.run(features(part));
    const spans = from.map((start, s) => bestSpans(scores, FRAMES, SYMBOL_COUNT, s, start));
    const events = await describe(spans, context, model);
    from = spans.map((list, s) => { const last = events[s].reduce((a, e, k) => (e.ends ? list[k][1] : a), 0); return Math.max(last - Math.trunc(STEP / HOP), 0); });
    const begin = at / PIANO_RATE;
    const moved = events.flat().map((e) => { const start = Math.max(0, e.start * seconds + begin); return { ...e, start, end: Math.max(start, e.end * seconds + begin) }; });
    join(found, moved.sort((a, b) => a.start - b.start || a.end - b.end || a.symbol - b.symbol));
    progress(Math.min(1, (i + STEP) / total));
  }
  const notes: PianoNote[] = [];
  const pedals: PedalPress[] = [];
  for (const [symbol, list] of found) {
    if (list.length) list[list.length - 1].ends = true;
    const kept = list.filter((e) => e.ends);
    kept.forEach((e, k) => { if (k + 1 < kept.length) e.end = Math.min(e.end, kept[k + 1].start); });
    for (const { start, end, velocity } of kept) {
      if (symbol >= 0) notes.push({ start, end, midi: symbol, velocity: Math.max(1, velocity) });
      else if (symbol === PEDAL) pedals.push({ start, end });
    }
  }
  return { notes: notes.sort((a, b) => a.start - b.start || a.midi - b.midi), pedals: pedals.sort((a, b) => a.start - b.start) };
}

/** Velocity and exact times (in frames) for the spans of one part, in the same order. */
async function describe(spans: [number, number][][], context: Float32Array, model: TranskunModel): Promise<Span[][]> {
  const count = spans.reduce((n, list) => n + list.length, 0);
  if (!count) return spans.map(() => []);
  const rows = new Float32Array(count * CONTEXT * 3);
  let r = 0;
  spans.forEach((list, s) => list.forEach(([a, b]) => {
    const ca = (s * FRAMES + a) * CONTEXT;
    const cb = (s * FRAMES + b) * CONTEXT;
    const o = r++ * 3 * CONTEXT;
    for (let d = 0; d < CONTEXT; d++) { rows[o + d] = context[ca + d]; rows[o + CONTEXT + d] = context[cb + d]; rows[o + 2 * CONTEXT + d] = context[ca + d] * context[cb + d]; }
  }));
  const { velocity, times } = await model.heads(rows, count);
  const last = Math.round(PART / HOP);
  let k = 0;
  return spans.map((list, s) => {
    let before = 0;
    return list.map(([a, b]) => {
      let v = 0;
      for (let j = 1; j < 128; j++) if (velocity[k * 128 + j] > velocity[k * 128 + v]) v = j;
      const start = Math.max(a + offset(times[k * 4]), before);
      const end = Math.max(b + offset(times[k * 4 + 1]), start + 1e-6);
      const span: Span = { start, end, symbol: SYMBOLS[s], velocity: v, begins: a > 0 || times[k * 4 + 2] > 0, ends: b < last || times[k * 4 + 3] > 0 };
      before = end;
      k++;
      return span;
    });
  });
}

/** Adds the events of the next part. The parts overlap: a newer version of a note replaces the older, and a note without a beginning is the rest of the last one. */
function join(found: Map<number, Span[]>, events: Span[]): void {
  for (const e of events) {
    let list = found.get(e.symbol);
    if (!list) found.set(e.symbol, (list = []));
    const last = list[list.length - 1];
    if (last && e.start < last.end) {
      if (e.begins) list[list.length - 1] = e;
      else { last.ends = e.ends; last.end = Math.max(e.end, last.end); }
    } else if (e.begins) list.push(e);
  }
}
