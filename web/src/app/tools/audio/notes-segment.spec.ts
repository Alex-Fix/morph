import { describe, expect, it } from 'vitest';
import { segmentNotes } from './notes-segment';

const FRAME = 0.016;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Frames of [pitch as a MIDI number (0: none), how many frames, confidence, level]. */
function track(parts: [midi: number, frames: number, conf?: number, db?: number][]) {
  const all = parts.flatMap(([m, n, c = m ? 0.95 : 0.02, db = m ? -20 : -80]) => Array.from({ length: n }, () => [m ? hz(m) : 0, c, db]));
  const col = (i: number) => Float32Array.from(all, (r) => r[i]);
  return { pitch: col(0), conf: col(1), db: col(2), frame: FRAME };
}
const short = (notes: { start: number; end: number; midi: number }[]) => notes.map((n) => [n.midi, Math.round(n.start / FRAME), Math.round(n.end / FRAME)]);

describe('segmentNotes', () => {
  it('finds notes and the gap between them', () => {
    expect(short(segmentNotes(track([[0, 10], [60, 20], [0, 10], [64, 25], [0, 5]])))).toEqual([[60, 10, 30], [64, 40, 65]]);
  });
  it('starts a new note where the pitch changes without a gap', () => {
    expect(short(segmentNotes(track([[60, 20], [62, 20], [60, 20]])))).toEqual([[60, 0, 20], [62, 20, 40], [60, 40, 60]]);
  });
  it('keeps vibrato and a short slip inside one note', () => {
    const t = track([[69, 60]]);
    t.pitch = t.pitch.map((_, i) => hz(69 + 0.4 * Math.sin(i / 2)));
    expect(short(segmentNotes(t))).toEqual([[69, 0, 60]]);
    expect(short(segmentNotes(track([[60, 20], [61, 2], [60, 20]])))).toEqual([[60, 0, 42]]);
  });
  it('splits a repeated note where the sound dips', () => {
    expect(segmentNotes(track([[60, 20], [60, 3, 0.4, -50], [60, 20]])).map((n) => n.midi)).toEqual([60, 60]);
  });
  it('gives the nearest half tone for a singer who is a little sharp', () => {
    expect(segmentNotes(track([[60.35, 30]])).map((n) => n.midi)).toEqual([60]);
  });
  it('gives nothing for silence, for unsure frames and for no frames', () => {
    expect(segmentNotes(track([[0, 50]]))).toEqual([]);
    expect(segmentNotes(track([[60, 50, 0.2]]))).toEqual([]);
    expect(segmentNotes(track([]))).toEqual([]);
  });
  it('is quick enough for ten minutes', () => {
    const t = track(Array.from({ length: 750 }, (_, i): [number, number] => [48 + (i * 7) % 30, 50]));
    t.pitch = t.pitch.map((p, i) => p * (1 + 0.004 * Math.sin(i)));
    expect(segmentNotes(t).length).toBeGreaterThan(700);
  }, 15000);
});
