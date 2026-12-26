import { describe, expect, it } from 'vitest';
import { KEY_CHOICES, TIME_SIGNATURES, barAt, chosenKey, heardBar, heardBars, keyLabel, leadIn, loopOf, metreOf, placeMelody, placeOfBar, startOfBar, steadyBars } from './notes-bars';
import { toMusicXml } from './notes-musicxml';

/** Quarters at 120: half a second each. */
const quarters = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ midi: 60, start: from + i / 2, end: from + (i + 1) / 2 }));

describe('steadyBars', () => {
  it('starts with the first note and covers the last', () => {
    expect(steadyBars(quarters(9), 120, { time: '4/4', upbeat: 0 })).toEqual([{ start: 1, end: 3 }, { start: 3, end: 5 }, { start: 5, end: 7 }]);
    expect(steadyBars(quarters(9), 120, { time: '3/4', upbeat: 0 }).map((b) => b.start)).toEqual([1, 2.5, 4]);
    expect(steadyBars([], 120, { time: '4/4', upbeat: 0 })).toEqual([]);
  });
  it('gives an upbeat a bar that begins before the first note', () => {
    expect(steadyBars(quarters(5), 120, { time: '4/4', upbeat: 1 })).toEqual([{ start: -0.5, end: 1.5 }, { start: 1.5, end: 3.5 }]);
    expect(leadIn({ time: '3/4', upbeat: 0.5 })).toBe(10);
    expect(leadIn({ time: '3/4', upbeat: 3 })).toBe(0);
  });
  it('has as many bars as the sheet music, for every time signature, tempo and upbeat', () => {
    const notes = Array.from({ length: 50 }, (_, i) => ({ midi: 60, start: i * 0.61 + (i % 3) * 0.05, end: i * 0.61 + 0.5 }));
    for (const time of TIME_SIGNATURES) for (const bpm of [60, 97, 140]) for (const upbeat of [0, 0.5, 1]) {
      expect(steadyBars(notes, bpm, { time, upbeat }).length, `${time} ${bpm} ${upbeat}`).toBe(toMusicXml(notes, bpm, { time, upbeat, fifths: 0 }).bars);
    }
  });
});

describe('the bars of notes that are too short for the grid', () => {
  // At 30 a sixteenth is half a second; these come every tenth, so the sheet music needs more room than they took.
  const fast = [...Array.from({ length: 30 }, (_, i) => ({ midi: 60 + (i % 12), start: 1 + i / 10, end: 1.08 + i / 10 })), { midi: 72, start: 40, end: 41 }];
  const at = placeMelody(fast, 30, { time: '2/4', upbeat: 0 });
  const bars = steadyBars(fast, 30, { time: '2/4', upbeat: 0 });
  it('are as many as in the sheet music', () => {
    expect(bars.length).toBe(toMusicXml(fast, 30, { time: '2/4', upbeat: 0, fifths: 0 }).bars);
  });
  it('start when the first note that the sheet music has in them is played', () => {
    expect(at[29].late).toBeGreaterThan(8);
    for (const i of [1, 2, 3]) {
      const first = fast[at.findIndex((n) => n.at >= i * 8)];
      expect(Math.abs(bars[i].start - first.start), `bar ${i + 1}`).toBeLessThanOrEqual(0.25);
    }
    // The long rest puts the grid right again.
    expect(at[30].late).toBe(0);
    expect(bars[barAt(bars, 40)].end - bars[barAt(bars, 40)].start).toBeCloseTo(4);
    for (const [i, b] of bars.entries()) { expect(b.end).toBeGreaterThanOrEqual(b.start); if (i) expect(b.start).toBe(bars[i - 1].end); }
  });
});

describe('bars', () => {
  it('knows its time signatures', () => {
    expect(TIME_SIGNATURES.map((t) => metreOf(t)).map((m) => [m.sixteenths, m.beats, m.compound])).toEqual([[8, 2, false], [12, 3, false], [16, 4, false], [12, 2, true], [24, 4, true]]);
  });
  const bars = heardBars([{ time: 0.5 }, { time: 2 }, { time: 4.1 }], 6);
  it('keeps the uneven bars of a recording', () => {
    expect(bars).toEqual([{ start: 0.5, end: 2 }, { start: 2, end: 4.1 }, { start: 4.1, end: 6 }]);
  });
  it('finds the bar at a time', () => {
    expect([0, 0.5, 1.99, 2, 4.2, 99].map((t) => barAt(bars, t))).toEqual([0, 0, 0, 1, 2, 2]);
    expect(barAt([], 1)).toBe(-1);
  });
  it('starts a bar with a note that was played a little early, and shows that bar then', () => {
    expect(startOfBar(bars[1], [0.5, 1.95, 2.5])).toBe(1.95);
    expect(startOfBar(bars[1], [0.5, 1.8, 2.5])).toBe(2);
    expect(startOfBar({ start: -1, end: 1 }, [0.5])).toBe(0);
    expect(heardBar(bars, 1.95)).toBe(1);
    expect([1.9, 99].map((t) => heardBar(bars, t))).toEqual([0, 2]);
    // In a short bar the note before is not an early one.
    expect(startOfBar({ start: 2, end: 2.5 }, [1.94, 2.06])).toBe(2);
  });
  it('starts the first bar with its first note, not with the rests before it', () => {
    expect(placeOfBar(bars, 0, [1.5, 1.95])).toBeCloseTo(1.4);
    expect(placeOfBar(bars, 1, [1.5, 1.95])).toBe(1.95);
  });
  it('repeats from bar line to bar line, with the notes that came a little early', () => {
    const starts = [0.5, 1.95, 2.5, 4.05];
    expect(loopOf(bars, { first: 1, last: 1 }, starts)).toEqual({ start: 2, end: 4.1, from: 1.95, to: 4.05 });
    expect(loopOf(bars, { first: 0, last: 2 }, starts)).toEqual({ start: 0.5, end: 6, from: 0.5, to: Infinity });
    // The rests before an upbeat belong to the beat, also when they are before the recording.
    expect(loopOf([{ start: -1, end: 1 }, { start: 1, end: 3 }], { first: 0, last: 0 }, [0.5, 1])).toEqual({ start: -1, end: 1, from: -1, to: 1 });
    expect(loopOf([{ start: 1, end: 1 }], { first: 0, last: 0 }, [1])).toBeNull();
  });
});

describe('keys', () => {
  it('are named with both keys of the signature', () => {
    expect([-6, -3, 0, 1, 6].map(keyLabel)).toEqual(['G♭ / E♭m (6♭)', 'E♭ / Cm (3♭)', 'C / Am', 'G / Em (1♯)', 'F♯ / D♯m (6♯)']);
    expect(new Set(KEY_CHOICES.map(keyLabel)).size).toBe(13);
  });
  it('say major or minor only when it was guessed', () => {
    expect(chosenKey({ fifths: -3, mode: 'minor' }, -3).mode).toBe('minor');
    expect(chosenKey({ fifths: -3, mode: 'minor' }, 2)).toEqual({ fifths: 2 });
  });
});
