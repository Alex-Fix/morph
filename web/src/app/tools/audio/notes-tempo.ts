import { DetectedNote } from './notes-segment';

export const MIN_BPM = 30;
export const MAX_BPM = 300;

/** A whole tempo that the staff can use, or null for text that is none. */
export function readBpm(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim() || NaN);
  return Number.isFinite(n) && Math.round(n) >= MIN_BPM && Math.round(n) <= MAX_BPM ? Math.round(n) : null;
}

/**
 * A guess: the beat whose grid of sixteenths fits the note starts best, drawn a little towards 100. It is often half or double the real
 * tempo (docs/design/2026-12-25-audio-to-notes.md), so the page lets the person change it.
 */
export function guessTempo(notes: readonly DetectedNote[]): number {
  let best = { score: Infinity, bpm: 100 };
  for (let bpm = 60; bpm <= 180; bpm++) {
    const step = 15 / bpm;
    let err = 0;
    for (let i = 1; i < notes.length; i++) { const d = (notes[i].start - notes[i - 1].start) / step; err += Math.abs(d - Math.round(d)); }
    const score = err / Math.max(1, notes.length - 1) + 0.08 * Math.abs(Math.log2(bpm / 100));
    if (score < best.score) best = { score, bpm };
  }
  return best.bpm;
}
