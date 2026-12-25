import { median } from './piano-notes';

/*
 * From what the beat model heard to a grid that can be written down. The model misses beats in quiet passages and hears eighths as beats in
 * busy ones; the grid keeps its pace, so that bars have the same length.
 */

/** Frames per second of the curves of the beat model. */
export const BEAT_FPS = 50;
/** How sure the model is that a beat (or the first beat of a bar) is at each frame, 0 to 1. */
export interface BeatCurves { beat: Float32Array; downbeat: Float32Array }

/** Shortest and longest beat, in seconds. */
const SHORT = 0.25;
const LONG = 2.5;
export const GRID_COSTS = {
  /** A change of pace, per squared octave between two beats. */
  pace: 14,
  /** A pace other than the usual one, per squared octave. */
  usual: 0.8,
  /** A beat that nothing speaks for; a sure one gives 1 more than `heard`. */
  silent: 0.5,
  heard: 1.5,
  /** A note starts on the beat. */
  onset: 0.15,
  /** A likely beat that falls between two beats of the grid. */
  skipped: 0.35,
  /** The usual beat of most music, in seconds, and how freely it differs (octaves). */
  common: 0.65,
  spread: 0.8,
};
type Costs = typeof GRID_COSTS;
/** The model is less sure than this: noise. */
const HEARD = 0.3;

const octaves = (a: number, b: number) => Math.log2(a / b) ** 2;
/** The largest value within two frames of a time. */
export const around = (v: Float32Array, seconds: number): number => {
  const f = Math.round(seconds * BEAT_FPS);
  let top = 0;
  for (let i = Math.max(0, f - 2); i <= Math.min(v.length - 1, f + 2); i++) top = Math.max(top, v[i]);
  return top;
};

/** The usual beat: the step at which the curve looks most like itself, if two steps fit then the more common one. */
export function usualBeat(beat: Float32Array, c: Costs = GRID_COSTS): number {
  const peaks: number[] = [];
  for (let i = 1; i < beat.length - 1; i++) if (beat[i] > 0.1 && beat[i] >= beat[i - 1] && beat[i] > beat[i + 1]) peaks.push(i);
  let best = { score: 0, step: c.common };
  for (let step = 15; step <= 75; step++) {
    let sum = 0;
    for (const i of peaks) {
      let top = 0;
      const wide = Math.max(1, Math.round(step * 0.05));
      for (let j = i + step - wide; j <= i + step + wide; j++) top = Math.max(top, beat[j] ?? 0);
      sum += beat[i] * top;
    }
    const score = sum * Math.exp(-0.5 * octaves(step / BEAT_FPS, c.common) / c.spread ** 2);
    if (score > best.score) best = { score, step: step / BEAT_FPS };
  }
  return best.step;
}

interface Point { time: number; likely: number; worth: number }
interface Step { to: number; from: number; gap: number; score: number; back: Step | null }

/** Beats at an even pace from before `from` to after `to`. `onsets` are the times where notes start. */
export function steadyBeats(curves: BeatCurves, onsets: readonly number[], from: number, to: number, c: Costs = GRID_COSTS): number[] {
  const { beat } = curves;
  const usual = usualBeat(beat, c);
  const points = pointsOf(beat, onsets, usual, c);
  if (points.length < 2) return extend([from, from + usual], from, to);

  // A state is a pair of neighbouring beats, so that a change of pace can be seen. Worth is counted by time, not by beat, or short beats would win.
  const passed = [0];
  for (const p of points) passed.push(passed[passed.length - 1] + p.likely);
  const steps: Step[][] = points.map(() => []);
  let last: Step | null = null;
  let lastScore = -Infinity;
  for (const [i, p] of points.entries()) {
    for (let j = i - 1; j >= 0; j--) {
      const gap = p.time - points[j].time;
      if (gap > LONG) break;
      if (gap < SHORT) continue;
      const own = (gap / usual) * (p.worth - c.usual * octaves(gap, usual)) - c.skipped * (passed[i] - passed[j + 1]);
      let best: Step = { to: i, from: j, gap, score: own - passed[j], back: null };
      for (const s of steps[j]) { const score = s.score + own - c.pace * octaves(gap, s.gap); if (score > best.score) best = { to: i, from: j, gap, score, back: s }; }
      steps[i].push(best);
      const score = best.score - (passed[points.length] - passed[i + 1]);
      if (score > lastScore) { lastScore = score; last = best; }
    }
  }
  if (!last) return extend([from, from + usual], from, to);
  const out = [points[last.to].time];
  for (let s: Step | null = last; s; s = s.back) out.push(points[s.from].time);
  return extend(out.reverse(), from, to);
}

/** Where a beat can be: where the model heard one, where notes start, and even steps between those. */
function pointsOf(beat: Float32Array, onsets: readonly number[], usual: number, c: Costs): Point[] {
  const times = [...onsets];
  for (let i = 1; i < beat.length - 1; i++) {
    if (beat[i] < HEARD || beat[i] < beat[i - 1] || beat[i] <= beat[i + 1]) continue;
    const t = i / BEAT_FPS;
    if (!onsets.some((o) => Math.abs(o - t) < 0.07)) times.push(t);
  }
  times.sort((a, b) => a - b);
  const points = times.map((time): Point => { const likely = around(beat, time); return { time, likely, worth: c.heard * likely - c.silent + c.onset }; });
  // The same peak may lie near two notes; only the first counts as passed over.
  points.forEach((p, i) => { if (i && p.time - points[i - 1].time < 0.07) p.likely = 0; });
  const fill = (list: readonly number[]) => {
    for (let i = 1; i < list.length; i++) {
      const gap = list[i] - list[i - 1];
      for (const n of new Set([Math.floor(gap / usual), Math.ceil(gap / usual)])) if (n >= 2) for (let k = 1; k < n; k++) points.push({ time: list[i - 1] + (gap * k) / n, likely: 0, worth: -c.silent });
    }
  };
  fill(times);
  fill(times.filter((_, i) => points[i].likely >= HEARD));
  return points.sort((a, b) => a.time - b.time);
}

/** Goes on at the pace of the first and last beats until everything is covered. */
function extend(beats: number[], from: number, to: number): number[] {
  const pace = (list: number[]) => median(list.slice(1).map((t, i) => t - list[i]));
  const first = pace(beats.slice(0, 5));
  const last = pace(beats.slice(-5));
  while (beats[0] > from + 0.05) beats.unshift(beats[0] - first);
  while (beats[beats.length - 1] <= to) beats.push(beats[beats.length - 1] + last);
  return beats;
}
