/*
 * Runs the small model of Beat This!: the analysis of the sound, and how likely a beat is at every moment, in windows of 30 s.
 * A port of beat_this, Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria, MIT licence (/licences/piano.txt).
 */
import { fft, melBands } from './piano-fft';
import { BeatCurves } from './piano-grid';

/** Samples per second that the model reads: half of what the piano model reads. */
export const BEATS_RATE = 22050;
const HOP = 441;
const WINDOW = 1024;
export const BEAT_MELS = 128;
export const BEAT_FRAMES = 1500;
const BORDER = 6;

/** One window of the picture ([1, BEAT_FRAMES, BEAT_MELS]) to a value per frame, above 0 where a beat (or the first beat of a bar) is likely. */
export type BeatModel = (picture: Float32Array) => Promise<{ beat: Float32Array; downbeat: Float32Array }>;

/** Half the sample rate, through a low-pass filter (31 taps, Hann window). */
export function halve(x: Float32Array): Float32Array {
  const taps = Array.from({ length: 31 }, (_, i) => { const k = i - 15; return (k ? Math.sin((Math.PI * k) / 2) / (Math.PI * k) : 0.5) * (0.5 + 0.5 * Math.cos((Math.PI * k) / 16)); });
  const sum = taps.reduce((a, b) => a + b, 0);
  const out = new Float32Array(Math.ceil(x.length / 2));
  for (let i = 0; i < out.length; i++) { let v = 0; for (let k = 0; k < 31; k++) v += (x[i * 2 + k - 15] ?? 0) * taps[k]; out[i] = v / sum; }
  return out;
}

/** 22.05 kHz mono to [frames, BEAT_MELS]. `mel` is [513, 128]. */
export function logMel(x: Float32Array, mel: Float32Array): Float32Array {
  const run = fft(WINDOW);
  const frames = Math.floor(x.length / HOP) + 1;
  const hann = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  const bands = melBands(mel, WINDOW / 2 + 1, BEAT_MELS);
  const re = new Float32Array(WINDOW);
  const im = new Float32Array(WINDOW);
  const size = new Float32Array(WINDOW / 2 + 1);
  const out = new Float32Array(frames * BEAT_MELS);
  for (let t = 0; t < frames; t++) {
    for (let i = 0; i < WINDOW; i++) {
      let s = t * HOP - WINDOW / 2 + i;
      if (s < 0) s = -s; // the ends are mirrored
      if (s >= x.length) s = 2 * x.length - 2 - s;
      re[i] = (x[s] ?? 0) * hann[i];
      im[i] = 0;
    }
    run(re, im);
    for (let k = 0; k <= WINDOW / 2; k++) size[k] = Math.hypot(re[k], im[k]) / Math.sqrt(WINDOW);
    bands.forEach(({ from, weights }, m) => {
      let e = 0;
      for (let k = 0; k < weights.length; k++) e += size[from + k] * weights[k];
      out[t * BEAT_MELS + m] = Math.log1p(1000 * e);
    });
  }
  return out;
}

/** Logits to 0 to 1. What is not a number says nothing about a beat; one such value would spoil the whole grid. */
const sure = (logits: Float32Array) => logits.map((x) => { const y = 1 / (1 + Math.exp(-x)); return Number.isFinite(x) && Number.isFinite(y) ? y : 0; });

/** Both curves over the whole recording, `BEAT_FPS` values a second. */
export async function trackBeats(x: Float32Array, mel: Float32Array, model: BeatModel, progress: (fraction: number) => void = () => undefined): Promise<BeatCurves> {
  const picture = logMel(x, mel);
  const frames = picture.length / BEAT_MELS;
  const starts: number[] = [];
  for (let s = -BORDER; s < frames - BORDER; s += BEAT_FRAMES - 2 * BORDER) starts.push(s);
  if (frames > BEAT_FRAMES - 2 * BORDER) starts[starts.length - 1] = frames - (BEAT_FRAMES - BORDER);
  const beat = new Float32Array(frames).fill(-1000);
  const down = new Float32Array(frames).fill(-1000);
  // The last window overlaps the one before it, which knows more about the shared frames; so go backwards and let it overwrite them.
  for (let i = starts.length - 1; i >= 0; i--) {
    const s = starts[i];
    const part = new Float32Array(BEAT_FRAMES * BEAT_MELS);
    const a = Math.max(s, 0);
    part.set(picture.subarray(a * BEAT_MELS, Math.min(s + BEAT_FRAMES, frames) * BEAT_MELS), (a - s) * BEAT_MELS);
    const r = await model(part);
    for (let f = BORDER; f < BEAT_FRAMES - BORDER; f++) { const at = s + f; if (at >= 0 && at < frames) { beat[at] = r.beat[f]; down[at] = r.downbeat[f]; } }
    progress((starts.length - i) / starts.length);
  }
  return { beat: sure(beat), downbeat: sure(down) };
}
