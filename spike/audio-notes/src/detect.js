// Candidate detectors. Every one returns [{start, end, midi}]. Works in Node and in a Web Worker.
import { PitchDetector } from 'pitchy';
import { outputToNotesFast } from './notes-fast.js';

const midiOf = (f) => 69 + 12 * Math.log2(f / 440);
export const RATE = { classic: 22050, swift: 16000, bp: 22050 };
const SILENCE = 1e-3;

const rmsDb = (x, a, n) => { let s = 0; for (let i = a; i < a + n; i++) s += (x[i] || 0) ** 2; return 10 * Math.log10(s / n + 1e-14); };
const peakOf = (x, a, b) => { let p = 0; for (let i = a; i < Math.min(b, x.length); i++) p = Math.max(p, Math.abs(x[i])); return p; };

/** YIN (de Cheveigne and Kawahara 2002), own implementation: cumulative mean normalised difference, parabolic refinement. */
function yinFrame(x, rate, buf, fmin = 50, fmax = 2000) {
  const maxTau = Math.min(Math.floor(rate / fmin), x.length >> 1), minTau = Math.floor(rate / fmax), W = x.length - maxTau;
  let sum = 0;
  buf[0] = 1;
  for (let tau = 1; tau < maxTau; tau++) {
    let d = 0;
    for (let i = 0; i < W; i++) { const e = x[i] - x[i + tau]; d += e * e; }
    sum += d;
    buf[tau] = sum > 0 ? (d * tau) / sum : 1;
  }
  let tau = -1;
  for (let t = Math.max(2, minTau); t < maxTau - 1; t++) if (buf[t] < 0.15) { while (t + 1 < maxTau - 1 && buf[t + 1] < buf[t]) t++; tau = t; break; }
  if (tau < 0) return [0, 0];
  const a = buf[tau - 1], b = buf[tau], c = buf[tau + 1], shift = (a - c) / (2 * (a - 2 * b + c)) || 0;
  return [rate / (tau + shift), 1 - b];
}

/** Pitch track with hop 256 samples at 22050 Hz, window 2048, frames centred. */
export function track(x, method, rate = RATE.classic) {
  const size = 2048, hop = 256, frames = Math.floor(x.length / hop);
  const mpm = method === 'mpm' ? PitchDetector.forFloat32Array(size) : null;
  const buf = new Float32Array(size), yb = new Float32Array(size);
  const pitch = [], conf = [], db = [];
  for (let f = 0; f < frames; f++) {
    buf.fill(0);
    const a = f * hop - size / 2;
    for (let i = Math.max(0, -a); i < size && a + i < x.length; i++) buf[i] = x[a + i];
    const [p, c] = mpm ? mpm.findPitch(buf, rate) : yinFrame(buf, rate, yb);
    const ok = p > 45 && p < 2100 && peakOf(x, f * hop, f * hop + hop) >= SILENCE && (!mpm || c > 0.8);
    pitch.push(ok ? p : 0);
    conf.push(ok ? Math.min(1, Math.max(0, c)) : 0);
    db.push(rmsDb(x, Math.max(0, f * hop - 256), 512));
  }
  return { pitch, conf, db, frame: hop / rate };
}

/** Naive segmentation: median filter, a new note whenever the rounded pitch changes, short notes dropped. */
export function segmentSimple({ pitch, frame }, minDur = 0.08) {
  const m = pitch.map((p) => (p ? Math.round(midiOf(p)) : -1));
  const s = m.map((_, i) => m.slice(Math.max(0, i - 3), i + 4).sort((a, b) => a - b)[Math.min(3, i)] ?? -1);
  const out = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j < s.length && s[j] === s[i]) j++;
    if (s[i] >= 0 && (j - i) * frame >= minDur) out.push({ start: i * frame, end: j * frame, midi: s[i] });
    i = j;
  }
  return out;
}

/** Port of swift-f0 0.3.0 segment_notes (MIT, Lars Nieradzik): dynamic programming over a pitch contour. */
export function segmentDp({ pitch, conf, db, frame }, holdMs = 80) {
  const n = pitch.length, m = pitch.map((p) => (p > 0 ? midiOf(p) : 0)), w = conf.map((c, i) => (pitch[i] > 0 ? c : 0));
  const at = (i) => db[i < 0 ? -i - 1 : i >= n ? 2 * n - i - 1 : i] ?? -140;
  const q = w.map((c, t) => {
    const cc = Math.min(0.99, Math.max(0.01, c));
    let l = -Infinity, r = -Infinity;
    for (let j = 0; j < 5; j++) { l = Math.max(l, at(t - 4 + j)); r = Math.max(r, at(t + j)); }
    return -Math.log(cc / (1 - cc)) + Math.max(0, Math.min(l, r) - db[t] - 10 * Math.log10(2));
  });
  const mu = [...new Set(m.filter((v) => v > 0).map((v) => Math.floor(v * 100 + 0.5) / 100))].sort((a, b) => a - b);
  if (!mu.length) return [];
  const beta = holdMs / 1000 / frame, vn = new Float64Array(mu.length).fill(Infinity), from = new Int32Array(mu.length);
  const back = new Int32Array(n + 1), kind = new Int32Array(n + 1).fill(-1);
  let best = 0;
  for (let t = 0; t < n; t++) {
    const start = best + beta;
    let j = 0;
    for (let k = 0; k < mu.length; k++) {
      if (start < vn[k]) { vn[k] = start; from[k] = t; }
      vn[k] += Math.min(2, Math.abs(mu[k] - m[t])) * w[t] + q[t];
      if (vn[k] < vn[j]) j = k;
    }
    if (vn[j] < best) { best = vn[j]; back[t + 1] = from[j]; kind[t + 1] = j; } else back[t + 1] = t;
  }
  const notes = [];
  for (let b = n; b > 0; b = back[b]) if (kind[b] >= 0) notes.push({ start: back[b] * frame, end: b * frame, midi: Math.floor(mu[kind[b]] + 0.5) });
  return notes.reverse();
}

/** SwiftF0 pitch track (windowed like the Python package: 1875 frames, 11 left, 10 lookahead). */
export async function swiftTrack(ort, session, x) {
  const HOP = 256, n = Math.max(1, Math.floor(x.length / HOP)), pitch = [], conf = [], db = [];
  const scalar = (v) => new ort.Tensor('float32', Float32Array.of(v), []);
  for (let start = 0; start < n; start += 1875) {
    const end = Math.min(start + 1875, n), left = Math.max(0, start - 11);
    const win = x.slice(left * HOP, end < n ? (end + 10) * HOP : x.length);
    const r = await session.run({ audio: new ort.Tensor('float32', win, [1, win.length]), fmin: scalar(46.875), fmax: scalar(2093.75) });
    for (let i = start - left; i < end - left; i++) {
      const silent = peakOf(x, (left + i) * HOP, (left + i + 1) * HOP) < SILENCE;
      pitch.push(r.pitch.data[i]);
      conf.push(silent ? 0 : r.confidence.data[i]);
    }
  }
  let prev = 0;
  for (let f = 0; f < pitch.length; f++) {
    let p = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) p += (x[i] || 0) ** 2;
    db.push(20 * Math.log10(Math.max(Math.sqrt((prev + p) / 512), 1e-7)));
    prev = p;
  }
  return { pitch, conf, db, frame: HOP / RATE.swift };
}

/** Basic Pitch: the ONNX model in onnxruntime-web, Spotify's own JS note creation (no TensorFlow.js). */
export async function basicPitch(ort, session, x, post, opts = {}) {
  const N = 43844, OVER = 30 * 256, HOP = N - OVER, pad = OVER / 2;
  const total = x.length + pad, frames = [], onsets = [];
  const want = Math.floor(x.length * (Math.floor(22050 / 256) / 22050));
  for (let s = 0; s < total && frames.length < want; s += HOP) {
    const win = new Float32Array(N);
    for (let i = 0; i < N; i++) { const k = s + i - pad; if (k >= 0 && k < x.length) win[i] = x[k]; }
    const r = await session.run({ 'serving_default_input_2:0': new ort.Tensor('float32', win, [1, N, 1]) });
    const note = r['StatefulPartitionedCall:1'].data, on = r['StatefulPartitionedCall:2'].data;
    for (let t = 15; t < 172 - 15 && frames.length < want; t++) {
      frames.push(Array.from(note.subarray(t * 88, t * 88 + 88)));
      onsets.push(Array.from(on.subarray(t * 88, t * 88 + 88)));
    }
  }
  const t0 = performance.now();
  const events = opts.fast ? outputToNotesFast(post, frames, onsets) : post.outputToNotesPoly(frames, onsets, 0.5, 0.3, 11);
  const notes = post.noteFramesToTime(events).map((e) => ({ start: e.startTimeSeconds, end: e.startTimeSeconds + e.durationSeconds, midi: e.pitchMidi })).sort((a, b) => a.start - b.start || a.midi - b.midi);
  notes.postMs = performance.now() - t0;
  return notes;
}
