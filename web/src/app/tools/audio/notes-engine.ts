/*
 * Runs the SwiftF0 model over a recording. The windows, the silence rule and the level follow swift-f0 0.3.0 (core.py),
 * Copyright (c) 2025-2026 Lars Nieradzik, MIT licence (/licences/swiftf0.txt).
 */
import { PitchTrack } from './notes-segment';

/** Samples per second that the model reads. The same as Whisper, so both share `decodeForSpeech`. */
export const NOTES_RATE = 16000;
/** Longest part that is analysed. */
export const MAX_NOTES_SECONDS = 600;
const HOP = 256;
/** Frames per run of the model (30 s), with what it needs to see before and after them. */
const WINDOW = 1875;
const LEFT = 11;
const AHEAD = 10;
/** Quieter than this is silence: the model answers digital silence with random notes. */
const SILENCE = 1e-3;
/** The model does not level the sound, so a very quiet recording (peak below about -35 dB) is made louder first. */
const QUIET = 0.0178;
const FMIN = 46.875;
const FMAX = 2093.75;

/** The small part of onnxruntime-web that is used, so a test can hand in the Node build or a fake. */
export interface NotesOrt {
  InferenceSession: { create(model: Uint8Array, options: Record<string, unknown>): Promise<NotesSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
}
export interface NotesSession { run(feeds: Record<string, unknown>): Promise<Record<string, { data: ArrayLike<number> }>> }

export const loadNotesSession = (ort: NotesOrt, model: Uint8Array): Promise<NotesSession> =>
  ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });

const peak = (x: Float32Array, a: number, b: number): number => {
  let p = 0;
  for (let i = a; i < Math.min(b, x.length); i++) p = Math.max(p, Math.abs(x[i]));
  return p;
};

/** The pitch of every 16 ms of 16 kHz mono sound. `progress` gets 0 to 1 after every window. Changes the level of a very quiet `x` in place. */
export async function trackPitch(ort: NotesOrt, session: NotesSession, x: Float32Array, progress: (fraction: number) => void = () => undefined): Promise<PitchTrack> {
  const n = Math.max(1, Math.floor(x.length / HOP));
  const out: PitchTrack = { pitch: new Float32Array(n), conf: new Float32Array(n), db: new Float32Array(n), frame: HOP / NOTES_RATE };
  const loudest = peak(x, 0, x.length);
  if (loudest < SILENCE) { out.db.fill(-140); progress(1); return out; }
  if (loudest < QUIET) for (let i = 0, k = 0.5 / loudest; i < x.length; i++) x[i] *= k;
  const scalar = (v: number) => new ort.Tensor('float32', Float32Array.of(v), []);
  for (let start = 0; start < n; start += WINDOW) {
    const end = Math.min(start + WINDOW, n);
    const left = Math.max(0, start - LEFT);
    const part = x.slice(left * HOP, end < n ? (end + AHEAD) * HOP : x.length);
    const r = await session.run({ audio: new ort.Tensor('float32', part, [1, part.length]), fmin: scalar(FMIN), fmax: scalar(FMAX) });
    const { pitch, confidence } = r;
    if (!pitch || !confidence || pitch.data.length < end - left) throw new Error('The model gave an unexpected result.');
    for (let f = start; f < end; f++) {
      out.pitch[f] = pitch.data[f - left];
      out.conf[f] = peak(x, f * HOP, (f + 1) * HOP) < SILENCE ? 0 : confidence.data[f - left];
    }
    progress(end / n);
  }
  let before = 0;
  for (let f = 0; f < n; f++) {
    let power = 0;
    for (let i = f * HOP; i < Math.min(x.length, (f + 1) * HOP); i++) power += x[i] * x[i];
    out.db[f] = 20 * Math.log10(Math.max(Math.sqrt((before + power) / (2 * HOP)), 1e-7));
    before = power;
  }
  return out;
}
