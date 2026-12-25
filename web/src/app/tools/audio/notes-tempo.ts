import { DetectedNote } from './notes-segment';

export const MIN_BPM = 30;
export const MAX_BPM = 300;

/** A whole tempo that the staff can use, or null for text that is none. */
export function readBpm(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim() || NaN);
  return Number.isFinite(n) && Math.round(n) >= MIN_BPM && Math.round(n) <= MAX_BPM ? Math.round(n) : null;
}

/** What a step between two notes costs when it is not a plain length (a sixteenth, an eighth, a quarter, ...). */
const ODD_LENGTH = 0.1;
/** What each halving or doubling away from 100 beats, and away from a quarter as the usual step, costs. */
const FAR_FROM_100 = 0.08;
const FAR_FROM_QUARTER = 0.06;
const isPlain = (sixteenths: number) => sixteenths > 0 && (sixteenths & (sixteenths - 1)) === 0;

/**
 * A guess: the beat whose grid of sixteenths fits the steps between the notes best. Fit alone is not enough: quarters at 60 are also dotted
 * quarters at 90, so plain lengths win. It is still often half or double the real tempo (docs/design/2026-12-25-audio-to-notes.md), so the
 * page lets the person change it.
 */
export function guessTempo(notes: readonly DetectedNote[]): number {
  const gaps = notes.slice(1).map((n, i) => n.start - notes[i].start);
  if (!gaps.length) return 100;
  const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
  let best = { score: Infinity, bpm: 100 };
  for (let bpm = 60; bpm <= 180; bpm++) {
    const step = 15 / bpm;
    let err = 0;
    for (const gap of gaps) { const d = gap / step; err += Math.abs(d - Math.round(d)) + (isPlain(Math.round(d)) ? 0 : ODD_LENGTH); }
    const score = err / gaps.length + FAR_FROM_100 * Math.abs(Math.log2(bpm / 100)) + FAR_FROM_QUARTER * Math.abs(Math.log2(usual / step / 4));
    if (score < best.score) best = { score, bpm };
  }
  return best.bpm;
}
