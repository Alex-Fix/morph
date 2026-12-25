import { median } from './piano-notes';

export interface Played { start: number; end: number; midi: number }
/** Notes that start together, low to high. */
export interface Onset<N extends Played = Played> { time: number; notes: N[] }

/** Notes that start within `gap` seconds of the first one are played together. */
export function groupOnsets<N extends Played>(notes: readonly N[], gap = 0.04): Onset<N>[] {
  const groups: N[][] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start || a.midi - b.midi)) {
    const g = groups[groups.length - 1];
    if (g && n.start - g[0].start < gap) g.push(n);
    else groups.push([n]);
  }
  return groups.map((g) => ({ time: median(g.map((n) => n.start)), notes: g.sort((a, b) => a.midi - b.midi) }));
}

/** What makes a split unlikely. The numbers were fitted to engraved piano music (docs/design/2026-12-25-piano-transcription.md). */
export const HAND_COSTS = {
  /** Half tones that one hand reaches. */
  span: 13,
  stretch: 0.3,
  tooFar: 4,
  /** Over five notes in one hand. */
  crowd: 10,
  /** The left hand above this, and the right hand below it (per half tone). */
  leftTop: 65,
  rightBottom: 60,
  register: 0.1,
  /** Moving a hand, per half tone. */
  move: 0.08,
  /** How fast the usual place of a hand follows what it plays. */
  follow: 0.3,
  /** The hands swap places. */
  cross: 2,
  /** A chord of three or more notes for one hand while the other has nothing to do. */
  alone: 0.5,
  /** Weight of the reach when the keys that are still held count too. */
  held: 0.15,
  /** A wide gap between two notes (per half tone, up to an octave) is where the hands part. */
  gap: 0.1,
};
type Costs = typeof HAND_COSTS;

interface Path { k: number; before: Path | null }
interface Hand { at: number; keys: { midi: number; end: number }[] }
interface State { cost: number; left: Hand; right: Hand; path: Path | null }
const BEAM = 12;

/** How many of the lowest notes of every onset are for the left hand: the cheapest way through the whole piece. */
export function splitHands(groups: readonly Onset[], c: Costs = HAND_COSTS): number[] {
  let states: State[] = [{ cost: 0, left: { at: 45, keys: [] }, right: { at: 72, keys: [] }, path: null }];
  const reach = (part: { midi: number }[]) => {
    const span = part[part.length - 1].midi - part[0].midi;
    return span > c.span ? c.tooFar + (span - c.span) * c.stretch : 0;
  };
  for (const g of groups) {
    const next: State[] = [];
    for (let k = 0; k <= g.notes.length; k++) {
      const parts = [g.notes.slice(0, k), g.notes.slice(k)];
      let own = g.notes.length >= 3 && (k === 0 || k === g.notes.length) ? c.alone : 0;
      if (k > 0 && k < g.notes.length) own -= Math.min(12, g.notes[k].midi - g.notes[k - 1].midi) * c.gap;
      for (const n of parts[0]) own += Math.max(0, n.midi - c.leftTop) * c.register;
      for (const n of parts[1]) own += Math.max(0, c.rightBottom - n.midi) * c.register;
      for (const p of parts) if (p.length) own += reach(p) + Math.max(0, p.length - 5) * c.crowd;
      for (const s of states) {
        let cost = s.cost + own;
        const hands = [s.left, s.right].map((h, i): Hand => {
          const p = parts[i];
          if (!p.length) return h;
          const middle = (p[0].midi + p[p.length - 1].midi) / 2;
          cost += Math.abs(middle - h.at) * c.move;
          const keys = h.keys.filter((x) => x.end > g.time + 0.05);
          const all = [...keys, ...p].sort((a, b) => a.midi - b.midi);
          if (keys.length && c.held) cost += c.held * Math.max(0, reach(all) - reach(p));
          return { at: middle * c.follow + h.at * (1 - c.follow), keys: all };
        });
        if (parts[0].length && parts[0][k - 1].midi > hands[1].at + 2) cost += c.cross;
        if (parts[1].length && parts[1][0].midi < hands[0].at - 2) cost += c.cross;
        next.push({ cost, left: hands[0], right: hands[1], path: { k, before: s.path } });
      }
    }
    next.sort((a, b) => a.cost - b.cost);
    states = next.slice(0, BEAM);
  }
  const out: number[] = [];
  for (let p = states[0].path; p; p = p.before) out.push(p.k);
  return out.reverse();
}
