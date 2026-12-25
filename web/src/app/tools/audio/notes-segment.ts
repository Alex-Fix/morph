/*
 * Turns a pitch contour into notes. Port of segment_notes from swift-f0 0.3.0 (music.py), Copyright (c) 2025-2026 Lars Nieradzik,
 * MIT licence. The licence text is in /licences/swiftf0.txt.
 */

/** One note: seconds from the start of the analysed part, and the MIDI number (60 is middle C, C4). */
export interface DetectedNote { start: number; end: number; midi: number }

/** One value per frame. `pitch` in Hz (0: none), `conf` from 0 to 1, `db` the level around the frame, `frame` the seconds per frame. */
export interface PitchTrack { pitch: Float32Array; conf: Float32Array; db: Float32Array; frame: number }

const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);

/**
 * Splits the frames into notes and gaps with the smallest total cost (dynamic programming). A note costs `holdMs`, a frame costs more the
 * further its pitch is from the pitch of its note, the less sure the detector is and the quieter it is than what surrounds it.
 */
export function segmentNotes({ pitch, conf, db, frame }: PitchTrack, holdMs = 80): DetectedNote[] {
  const n = pitch.length;
  const m = new Float64Array(n);
  const w = new Float64Array(n);
  const cents = new Set<number>();
  for (let i = 0; i < n; i++) {
    if (!(pitch[i] > 0) || !Number.isFinite(pitch[i])) continue;
    m[i] = midiOf(pitch[i]);
    w[i] = conf[i];
    cents.add(Math.floor(m[i] * 100 + 0.5));
  }
  if (!cents.size) return [];
  const mu = Float64Array.from([...cents].sort((a, b) => a - b), (c) => c / 100);
  const level = (i: number) => db[i < 0 ? -i - 1 : i >= n ? 2 * n - i - 1 : i] ?? -140;
  const beta = holdMs / 1000 / frame;
  const cost = new Float64Array(mu.length).fill(Infinity);
  const from = new Int32Array(mu.length);
  const back = new Int32Array(n + 1);
  const kind = new Int32Array(n + 1).fill(-1);
  let best = 0;
  for (let t = 0; t < n; t++) {
    const c = Math.min(0.99, Math.max(0.01, w[t]));
    let left = -Infinity;
    let right = -Infinity;
    for (let j = 0; j < 5; j++) { left = Math.max(left, level(t - 4 + j)); right = Math.max(right, level(t + j)); }
    const q = -Math.log(c / (1 - c)) + Math.max(0, Math.min(left, right) - db[t] - 10 * Math.log10(2));
    const open = best + beta;
    let low = 0;
    for (let k = 0; k < mu.length; k++) {
      if (open < cost[k]) { cost[k] = open; from[k] = t; }
      cost[k] += Math.min(2, Math.abs(mu[k] - m[t])) * w[t] + q;
      if (cost[k] < cost[low]) low = k;
    }
    if (cost[low] < best) { best = cost[low]; back[t + 1] = from[low]; kind[t + 1] = low; } else back[t + 1] = t;
  }
  const notes: DetectedNote[] = [];
  for (let b = n; b > 0; b = back[b]) if (kind[b] >= 0) notes.push({ start: back[b] * frame, end: b * frame, midi: Math.floor(mu[kind[b]] + 0.5) });
  return notes.reverse();
}
