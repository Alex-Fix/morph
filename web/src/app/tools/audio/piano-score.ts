import { TimeSignature, metreOf } from './notes-bars';
import { BeatBar, evenBars, findBars } from './piano-bars';
import { BeatCurves, steadyBeats } from './piano-grid';
import { Onset, groupOnsets, splitHands } from './piano-hands';
import { Key, findKey } from './piano-key';
import { PedalPress, PianoNote, median } from './piano-notes';

/** Parts of a quarter note that the score counts in: thirds and eighths of it both fit. */
export const QUARTER = 24;
/** Beats with a note of three eighths (6/8, 12/8). */
export const DOTTED = 36;

/** Notes of one voice that start together, in `QUARTER` parts from the start of the piece. */
export interface Chord { at: number; to: number; midis: number[]; /** Seconds in the recording, for each note. */ times: number[] }
export interface Bar {
  from: number;
  to: number;
  /** Seconds in the recording. */
  time: number;
  /** Where its beats start, counted from the bar, with the end of the bar as the last value. */
  beats: number[];
  /** How many equal parts each beat has. */
  divisions: number[];
  /** The beat is three eighths. */
  compound: boolean;
}
/** The right hand (upper staff), then the left hand. Each has the voice that moves and the voice of notes held against it. */
export type Staves = [right: [Chord[], Chord[]], left: [Chord[], Chord[]]];
export interface PianoScore { bars: Bar[]; /** Where the last bar ends, in seconds in the recording. */ end: number; staves: Staves; key: Key; /** Beats per minute. */ bpm: number }

/** Beats from the start of the grid. */
function placer(beats: readonly number[]): (time: number) => number {
  return (t) => {
    let a = 0;
    let b = beats.length - 2;
    while (a < b) { const m = (a + b + 1) >> 1; if (beats[m] <= t) a = m; else b = m - 1; }
    return a + (t - beats[a]) / (beats[a + 1] - beats[a]);
  };
}

const miss = (parts: readonly number[], n: number) => parts.reduce((s, f) => s + Math.abs(f * n - Math.round(f * n)) / n, 0);

/** A note this part of a beat before a beat belongs to it. */
const EARLY = 0.08;

/** Where notes start within each beat, 0 to 1. A note just before a beat belongs to it. */
function partsOf(positions: readonly number[], beats: number): number[][] {
  const parts: number[][] = Array.from({ length: beats }, () => []);
  for (const p of positions) { const i = Math.floor(p + EARLY); parts[i]?.push(Math.max(0, p - i)); }
  return parts;
}

/** What a change between 4/4 and 12/8 (and a start in 12/8) costs, against how much better the notes fit. */
const SWITCH = 1.2;
/** For every bar: whether its beats are three eighths. It stays the same until many beats say otherwise; single triplets are written as such. */
export function compoundBars(parts: readonly number[][], bars: readonly { first: number; count: number }[]): boolean[] {
  const thirds = bars.map((b) => parts.slice(b.first, b.first + b.count).reduce((sum, f) => {
    const inner = f.filter((x) => x > 0.12 && x < 0.88);
    return sum + (inner.length ? miss(inner, 4) - miss(inner, 3) : 0);
  }, 0));
  let cost = [0, SWITCH];
  const back: number[][] = [];
  for (const v of thirds) {
    const from = [cost[1] + SWITCH < cost[0] ? 1 : 0, cost[0] + SWITCH < cost[1] ? 0 : 1];
    back.push(from);
    cost = [cost[from[0]] + (from[0] === 0 ? 0 : SWITCH) + Math.max(0, v), cost[from[1]] + (from[1] === 1 ? 0 : SWITCH) + Math.max(0, -v)];
  }
  const out: boolean[] = [];
  let k = cost[1] < cost[0] ? 1 : 0;
  for (let i = bars.length - 1; i >= 0; i--) { out.push(k === 1); k = back[i][k]; }
  return out.reverse();
}

/** Into how many equal parts a beat is cut. More parts cost more, and so do two notes that fall on the same one. */
export function divide(parts: readonly number[], compound: boolean): number {
  const choices: [number, number][] = compound ? [[3, 0], [6, 0.03], [12, 0.09]] : [[2, 0], [4, 0.015], [3, 0.03], [6, 0.07], [8, 0.08]];
  let best = { n: choices[0][0], cost: Infinity };
  for (const [n, extra] of choices) {
    const places = parts.map((f) => Math.round(f * n));
    const same = places.length - new Set(places).size;
    const cost = (miss(parts, n) + same * 0.12) / Math.max(1, parts.length) + extra;
    if (cost < best.cost) best = { n, cost };
  }
  return best.n;
}

/** Bars that a person asked for, instead of those that were heard. `upbeat` counts the beats before the first whole bar. */
export interface ChosenBars { time: TimeSignature; upbeat: number }

/** The same number of beats in every bar. The first and the last bar are filled up. */
function chosenBars(heard: readonly number[], count: number, upbeat: number): { beats: number[]; bars: BeatBar[] } {
  const beats = [...heard];
  const step = beats.length > 1 ? beats[1] - beats[0] : 0.6;
  const last = beats.length > 1 ? beats[beats.length - 1] - beats[beats.length - 2] : step;
  if (upbeat % count) for (let i = upbeat % count; i < count; i++) beats.unshift(beats[0] - step);
  while (beats.length % count) beats.push(beats[beats.length - 1] + last);
  return { beats, bars: Array.from({ length: beats.length / count }, (_, i) => ({ first: i * count, count })) };
}

/** Turns what was played into bars, staves and voices. */
export function makeScore(notes: readonly PianoNote[], pedals: readonly PedalPress[], curves: BeatCurves, chosen?: ChosenBars): PianoScore {
  const groups = groupOnsets(notes);
  const onsets = groups.map((g) => g.time);
  const end = Math.max(...notes.map((n) => n.end));
  const heard = steadyBeats(curves, onsets, onsets[0], Math.max(end, onsets[onsets.length - 1] + 0.3));
  // The model may hear beats in the noise before the music.
  const raw = heard.slice(Math.max(0, heard.findIndex((t) => t > onsets[0] + 0.05) - 1));
  // `raw` has one beat after the last note; it is the end of the last bar.
  const metre = chosen && metreOf(chosen.time);
  const found = metre ? chosenBars(raw.slice(0, -1), metre.beats, chosen.upbeat) : evenBars(raw.slice(0, -1), findBars(raw.slice(0, -1), curves), onsets);
  // No note starts in the last bars, and what is held into them has ended: they would be empty.
  const empty = (first: number) => found.beats[first] - EARLY * (found.beats[first] - found.beats[first - 1]) > onsets[onsets.length - 1] && found.beats[first] > end - 0.15;
  while (found.bars.length > 1 && empty(found.bars[found.bars.length - 1].first)) found.beats.length = found.bars.pop()!.first;
  const after = raw.find((t) => t > found.beats[found.beats.length - 1] + 0.05);
  const beats = [...found.beats, after ?? 2 * found.beats[found.beats.length - 1] - found.beats[found.beats.length - 2]];

  const place = placer(beats);
  const parts = partsOf(onsets.map(place), beats.length - 1);
  const compound = metre ? found.bars.map(() => metre.compound) : compoundBars(parts, found.bars);
  const units: number[] = [];
  const divisions: number[] = [];
  found.bars.forEach((b, i) => { for (let k = b.first; k < b.first + b.count; k++) { units.push(compound[i] ? DOTTED : QUARTER); divisions.push(divide(parts[k], compound[i])); } });
  const starts = [0];
  for (const u of units) starts.push(starts[starts.length - 1] + u);
  const beatAt = (at: number) => { const i = starts.findIndex((s) => s > at) - 1; return i < 0 ? units.length - 1 : i; };
  const grid: Grid = {
    snap: (time) => {
      const p = place(time);
      const i = Math.max(0, Math.min(units.length - 1, Math.floor(p + EARLY)));
      return starts[i] + (Math.min(divisions[i], Math.max(0, Math.round((p - i) * divisions[i]))) * units[i]) / divisions[i];
    },
    unit: (at) => units[beatAt(at)],
    step: (at) => { const i = beatAt(at); return units[i] / divisions[i]; },
    beat: (at, after) => starts.reduce((best, s) => (s > after && (best <= after || Math.abs(s - at) < Math.abs(best - at)) ? s : best), 0),
    end: starts[starts.length - 1],
  };
  const bars = found.bars.map((b, i): Bar => ({
    from: starts[b.first], to: starts[b.first + b.count], time: beats[b.first], compound: compound[i],
    beats: starts.slice(b.first, b.first + b.count + 1).map((x) => x - starts[b.first]), divisions: divisions.slice(b.first, b.first + b.count),
  }));

  const splits = splitHands(groups);
  const hand = (left: boolean) => voices(groups.map((g, i): Onset<PianoNote> => ({ time: g.time, notes: left ? g.notes.slice(0, splits[i]) : g.notes.slice(splits[i]) })).filter((g) => g.notes.length), grid, pedals);
  return { bars, end: beats[beats.length - 1], staves: [hand(false), hand(true)], key: findKey(notes), bpm: Math.round(60 / median(beats.slice(1).map((t, i) => t - beats[i]))) };
}

/** The places where notes can start and end. All of them can be written as notes of the length that they have. */
interface Grid {
  /** The place nearest to a time in the recording. */
  snap(time: number): number;
  /** The length of the beat at a place. */
  unit(at: number): number;
  /** The shortest note there: one of the equal parts of its beat. */
  step(at: number): number;
  /** The start of a beat nearest to `at`, but after `after`. */
  beat(at: number, after: number): number;
  end: number;
}

/** Splits one hand into the notes that move and the keys that stay down while others move. */
function voices(groups: readonly Onset<PianoNote>[], { snap, unit: unitAt, step, beat, end }: Grid, pedals: readonly PedalPress[]): [Chord[], Chord[]] {
  // Onsets that fall on the same place become one chord.
  const places: { at: number; notes: PianoNote[] }[] = [];
  for (const g of groups) {
    // The end of the piece is no place to start.
    const at = Math.min(snap(g.time), end - step(end - 1));
    const last = places[places.length - 1];
    if (!last || at > last.at) { places.push({ at, notes: [...g.notes] }); continue; }
    // The same key again: it needs a place of its own, the next one.
    const again = g.notes.filter((n) => last.notes.some((m) => m.midi === n.midi));
    last.notes.push(...g.notes.filter((n) => !again.includes(n)));
    const next = last.at + step(last.at);
    if (again.length && next < end) places.push({ at: next, notes: again });
  }
  const down = (t: number) => pedals.some((p) => p.start <= t && t < p.end);
  const moving: Chord[] = [];
  const held: Chord[] = [];
  const chord = (at: number, to: number, notes: readonly PianoNote[]): Chord => { const s = [...notes].sort((a, b) => a.midi - b.midi); return { at, to: Math.max(at + step(at), to), midis: s.map((n) => n.midi), times: s.map((n) => n.start) }; };
  places.forEach((g, i) => {
    const next = places[i + 1]?.at;
    const unit = unitAt(g.at);
    const release = (n: PianoNote) => snap(n.end);
    if (next === undefined) { moving.push(chord(g.at, Math.max(...g.notes.map(release)), g.notes)); return; }
    // Held on for a beat or more while the hand plays on. A chord that stays down as a whole is only that when it stays for long.
    const long = g.notes.filter((n) => release(n) >= next + unit);
    const stay = long.length < g.notes.length || g.notes.every((n) => release(n) >= next + 2 * unit) ? long : [];
    const move = g.notes.filter((n) => !stay.includes(n));
    if (stay.length) {
      // Whole beats: nobody can tell from the sound when exactly a held key was let go.
      held.push(chord(g.at, beat(Math.max(...stay.map(release)), g.at + unit / 2), stay));
    }
    if (!move.length) return;
    const last = Math.max(...move.map((n) => n.end));
    const until = snap(last);
    // A short gap before the next note is how a key is let go and not a rest; under the pedal any gap is.
    const rest = !down(last) && next - until >= unit / 2 && until - g.at < (next - g.at) * 0.6;
    moving.push(chord(g.at, rest ? until : next, move));
  });
  for (const list of [moving, held]) list.forEach((c, i) => { if (list[i + 1]) c.to = Math.min(c.to, list[i + 1].at); });
  return [moving, held];
}
