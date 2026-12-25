import { TimeBar, earlyIn } from './notes-bars';
import { DetectedNote } from './notes-segment';
import { PedalPress } from './piano-notes';

/** "recorded" needs a piano recording: nobody measures how loud a melody was sung. */
export type Dynamics = 'recorded' | 'p' | 'mp' | 'mf' | 'f';
export type Pedal = 'recorded' | 'bars' | 'off';

/** Key strengths, 1 to 127, that sound like the marks. */
export const STRENGTHS: Record<Exclude<Dynamics, 'recorded'>, number> = { p: 45, mp: 60, mf: 76, f: 96 };

/** A note as it is played: `end` is when its sound is stopped, which the pedal can put off. */
export interface SoundNote { midi: number; start: number; end: number; velocity: number }

export interface SoundOptions { dynamics: Dynamics; pedal: Pedal; /** From the recording. */ pedals: readonly PedalPress[]; bars: readonly TimeBar[] }

/** What the instrument has to do: how hard each key goes down and when its sound stops. */
export function soundOf(notes: readonly (DetectedNote & { velocity?: number })[], o: SoundOptions): SoundNote[] {
  const held = o.pedal === 'bars' ? heldInBar : heldUntil;
  const presses = [...(o.pedal === 'bars' ? o.bars : o.pedal === 'recorded' ? o.pedals : [])].sort((a, b) => a.start - b.start);
  const again = new Map<number, number>();
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const out: SoundNote[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const n = sorted[i];
    // The same key again: the string starts anew.
    const end = Math.min(held(presses, n.end, n.start), again.get(n.midi) ?? Infinity);
    again.set(n.midi, n.start);
    out.push({ midi: n.midi, start: n.start, end, velocity: o.dynamics === 'recorded' ? (n.velocity ?? STRENGTHS.mf) : STRENGTHS[o.dynamics] });
  }
  return out.reverse();
}

/** A key let go this long after a bar line was only tied to the next note. */
const LEGATO = 0.15;
/** The pedal comes up at every bar line, and catches again what is still held then: not a note that ends there, or its harmony would sound through the whole next bar. */
function heldInBar(bars: readonly TimeBar[], end: number, start: number): number {
  const until = heldUntil(bars, end);
  const bar = bars.find((b) => b.end === until && b.start <= end);
  if (!bar) return until;
  const over = end - bar.start < Math.min(LEGATO, (bar.end - bar.start) / 4);
  return over && start < bar.start - earlyIn(bar) ? bar.start : until;
}

/** When the pedal is down as the key comes up, the sound goes on until the pedal comes up. */
function heldUntil(presses: readonly { start: number; end: number }[], time: number): number {
  let a = 0;
  let b = presses.length - 1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (presses[m].start > time) b = m - 1;
    else if (presses[m].end <= time) a = m + 1;
    else return presses[m].end;
  }
  return time;
}
