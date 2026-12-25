import { TimeBar } from './notes-bars';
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
  const presses = [...(o.pedal === 'bars' ? o.bars : o.pedal === 'recorded' ? o.pedals : [])].sort((a, b) => a.start - b.start);
  const again = new Map<number, number>();
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const out: SoundNote[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const n = sorted[i];
    // The same key again: the string starts anew.
    const end = Math.min(heldUntil(presses, n.end), again.get(n.midi) ?? Infinity);
    again.set(n.midi, n.start);
    out.push({ midi: n.midi, start: n.start, end, velocity: o.dynamics === 'recorded' ? (n.velocity ?? STRENGTHS.mf) : STRENGTHS[o.dynamics] });
  }
  return out.reverse();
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
