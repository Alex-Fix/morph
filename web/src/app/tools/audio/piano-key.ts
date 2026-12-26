import { Played } from './piano-hands';

export interface Key { /** Sharps (above 0) or flats (below 0) in the key signature. */ fifths: number; /** Not known when a person chose the signature. */ mode?: 'major' | 'minor' }

// How well each half tone above the keynote fits a key (Krumhansl and Kessler).
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
/** Notes outside the seven of the key signature cost this much, in parts of all the sounding time. */
export const KEY_COSTS = { outside: 2 };

const correlation = (a: readonly number[], b: readonly number[]): number => {
  const ma = a.reduce((x, y) => x + y) / 12;
  const mb = b.reduce((x, y) => x + y) / 12;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < 12; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb || 1);
};

/** One key for the whole piece. Relative keys share a signature, so only the word "minor" may be wrong between them. */
export function findKey(notes: readonly Played[], costs = KEY_COSTS): Key {
  const time = new Array<number>(12).fill(0);
  for (const n of notes) time[n.midi % 12] += Math.min(2, n.end - n.start) + 0.1;
  const all = time.reduce((a, b) => a + b, 0) || 1;
  let best = { score: -Infinity, fifths: 0, mode: 'major' as 'major' | 'minor' };
  for (let tonic = 0; tonic < 12; tonic++) for (const mode of ['major', 'minor'] as const) {
    const major = mode === 'major' ? tonic : (tonic + 3) % 12;
    const scale = [0, 2, 4, 5, 7, 9, 11].map((s) => (major + s) % 12);
    const inside = scale.reduce((sum, s) => sum + time[s], 0) / all;
    const profile = mode === 'major' ? MAJOR : MINOR;
    const score = correlation(time, time.map((_, i) => profile[(i - tonic + 12) % 12])) - costs.outside * (1 - inside);
    const fifths = (major * 7) % 12;
    if (score > best.score) best = { score, fifths: fifths > 6 ? fifths - 12 : fifths, mode };
  }
  return { fifths: best.fifths, mode: best.mode };
}

const LINE = 'FCGDAEB';
/** The name of a black or white key that is closest to the key signature, on the line of fifths. */
export function spell(midi: number, fifths: number): { step: string; alter: number; octave: number } {
  let f = ((midi % 12) * 7) % 12;
  while (f < fifths - 4) f += 12;
  while (f >= fifths + 8) f -= 12;
  const alter = Math.floor((f + 1) / 7);
  return { step: LINE[(((f + 1) % 7) + 7) % 7], alter, octave: Math.floor((midi - alter) / 12) - 1 };
}
/** What the key signature does to a step: 1, 0 or -1 half tones. */
export function inSignature(step: string, fifths: number): number {
  const i = LINE.indexOf(step);
  return fifths > 0 ? Number(i < fifths) : -Number(i >= 7 + fifths);
}
