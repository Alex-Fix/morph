import { BeatCurves, around } from './piano-grid';

/** A bar: its first beat and how many beats it has. */
export interface BeatBar { first: number; count: number }

export const BAR_COSTS = {
  /** One bar of another length. */
  odd: 10,
  /** The time signature changes for good. */
  change: 25,
  /** How sure the model can be about one beat. */
  sure: 0.9,
  /** Two beats a bar must be clearly better than four. */
  two: 0.12,
};
type Costs = typeof BAR_COSTS;
const METRES = [4, 3, 2];
const LONGEST = 7;

/** The likeliest bars, with as few changes of length as the beats allow. */
export function findBars(beats: readonly number[], curves: BeatCurves, c: Costs = BAR_COSTS): BeatBar[] {
  const n = beats.length;
  const p = beats.map((t) => Math.min(c.sure, Math.max(1 - c.sure, around(curves.downbeat, t))));
  // What the bar [s, e) says about its beats: the first is a first beat, the others are not.
  const inside = [0];
  for (const x of p) inside.push(inside[inside.length - 1] + Math.log(1 - x));
  const worth = (s: number, e: number) => Math.log(p[s]) + inside[e] - inside[s + 1];
  interface Cell { score: number; from: number; metre: number }
  const best: Cell[][] = Array.from({ length: n + 1 }, () => METRES.map(() => ({ score: -Infinity, from: -1, metre: 0 })));
  best[0] = METRES.map(() => ({ score: 0, from: -1, metre: 0 }));
  for (let e = 1; e <= n; e++) METRES.forEach((m, k) => {
    for (let len = 1; len <= Math.min(e, LONGEST); len++) {
      const s = e - len;
      // The piece may start within a bar, and it may stop within one.
      const own = worth(s, e) - (len === m ? 0 : (s === 0 || e === n) && len < m ? 0.5 : c.odd + 0.3 * Math.abs(len - m)) - (m === 2 ? c.two : 0);
      best[s].forEach((before, j) => {
        const score = before.score + own - (j === k ? 0 : c.change);
        if (score > best[e][k].score) best[e][k] = { score, from: s, metre: j };
      });
    }
  });
  const bars: BeatBar[] = [];
  let k = best[n].reduce((a, x, i) => (x.score > best[n][a].score ? i : a), 0);
  for (let e = n; e > 0;) { const cell = best[e][k]; bars.push({ first: cell.from, count: e - cell.from }); e = cell.from; k = cell.metre; }
  return bars.reverse();
}

/** The length that most bars have. */
export function usualMetre(bars: readonly BeatBar[]): number {
  const sum = new Map<number, number>();
  for (const b of bars) sum.set(b.count, (sum.get(b.count) ?? 0) + 1);
  return [...sum].reduce((a, b) => (b[1] > a[1] ? b : a), [4, 0])[0];
}

/**
 * A bar with a long held note or a silence has no beats to count, so an odd length there is only a wrong guess: the quiet stretch gets as many beats
 * as make the bar whole. Starts and ends in the middle of a bar are filled up too. Returns new beats with their bars.
 */
export function evenBars(beats: readonly number[], bars: readonly BeatBar[], onsets: readonly number[]): { beats: number[]; bars: BeatBar[] } {
  const metreAt = bars.map((_, i) => usualMetre(bars.slice(Math.max(0, i - 4), i + 5)));
  const out: number[] = [];
  const made: BeatBar[] = [];
  bars.forEach((bar, i) => {
    const metre = metreAt[i];
    let times = beats.slice(bar.first, bar.first + bar.count);
    const end = beats[bar.first + bar.count] ?? times[times.length - 1] + (times[times.length - 1] - (beats[bar.first + bar.count - 2] ?? times[0] - 0.6));
    if (times.length !== metre && i === 0 && times.length < metre) {
      const step = (beats[1] ?? end) - beats[0];
      while (times.length < metre) times.unshift(times[0] - step);
    } else if (times.length !== metre && i === bars.length - 1 && times.length < metre) {
      const step = end - times[times.length - 1];
      while (times.length < metre) times.push(times[times.length - 1] + step);
    } else if (times.length !== metre) times = refill(times, end, metre, onsets) ?? times;
    // Two whole bars can come out of one.
    const parts = times.length % metre === 0 ? times.length / metre : 1;
    for (let k = 0; k < parts; k++) made.push({ first: out.length + (k * times.length) / parts, count: times.length / parts });
    out.push(...times);
  });
  return { beats: out, bars: made };
}

/** Finds the longest stretch of a bar where no note starts, and gives it more or fewer beats. */
function refill(times: number[], end: number, metre: number, onsets: readonly number[]): number[] | null {
  const edges = [...times, end];
  const quiet = (a: number, b: number) => !onsets.some((o) => o > a + 0.1 && o < b - 0.1);
  let best = { from: 0, to: 0 };
  for (let a = 0; a < times.length; a++) for (let b = a + 2; b <= times.length; b++) if (b - a > best.to - best.from && quiet(edges[a], edges[b])) best = { from: a, to: b };
  const now = best.to - best.from;
  if (!now) return null;
  for (const bars of [1, 2, 3]) {
    const want = now + bars * metre - times.length;
    if (want < 1 || want / now < 0.5 || want / now > 2) continue;
    const a = edges[best.from];
    const b = edges[best.to];
    return [...times.slice(0, best.from), ...Array.from({ length: want }, (_, k) => a + ((b - a) * k) / want), ...times.slice(best.to)];
  }
  return null;
}
