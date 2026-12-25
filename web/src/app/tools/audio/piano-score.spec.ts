import { describe, expect, it } from 'vitest';
import { findBars, evenBars } from './piano-bars';
import { BEAT_FPS, BeatCurves, steadyBeats, usualBeat } from './piano-grid';
import { groupOnsets, splitHands } from './piano-hands';
import { findKey, inSignature, spell } from './piano-key';
import { toMidi } from './notes-midi';
import { cut, toPianoXml } from './piano-musicxml';
import { PianoNote } from './piano-notes';
import { PianoScore, QUARTER, compoundBars, divide, makeScore } from './piano-score';

const note = (start: number, end: number, midi: number, velocity = 80): PianoNote => ({ start, end, midi, velocity });
/** Curves with a sure beat at each time; `down` are first beats of bars. */
function curves(seconds: number, beats: readonly number[], down: readonly number[]): BeatCurves {
  const make = (at: readonly number[]) => { const v = new Float32Array(Math.ceil(seconds * BEAT_FPS)).fill(0.02); for (const t of at) v[Math.round(t * BEAT_FPS)] = 0.95; return v; };
  return { beat: make(beats), downbeat: make(down) };
}
const steps = (n: number, step: number, from = 1) => Array.from({ length: n }, (_, i) => from + i * step);
const signature = (s: PianoScore) => s.bars.map((b) => (b.compound ? `${b.divisions.length * 3}/8` : `${b.divisions.length}/4`));

/** Every voice of every bar must be exactly as long as the bar. Returns the lengths that are not. */
function wrongBars(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  const wrong: string[] = [];
  let bar = 0;
  for (const m of doc.querySelectorAll('measure')) {
    const [beats, type] = ['beats', 'beat-type'].map((t) => Number(m.querySelector(t)?.textContent));
    if (beats) bar = (beats * 4 * QUARTER) / type;
    let at = 0;
    for (const el of m.children) {
      const length = Number(el.querySelector('duration')?.textContent);
      if (el.tagName === 'backup') { if (at !== bar || length !== bar) wrong.push(`${m.getAttribute('number')}: ${at}`); at = 0; }
      else if ((el.tagName === 'note' && !el.querySelector('chord')) || el.tagName === 'forward') at += length;
    }
    if (at !== bar) wrong.push(`${m.getAttribute('number')}: ${at}`);
  }
  return wrong;
}

describe('beats', () => {
  it('finds the usual beat, also when some stretches are heard twice as fast', () => {
    expect(usualBeat(curves(40, steps(50, 0.7), []).beat)).toBeCloseTo(0.7, 1);
    expect(usualBeat(curves(40, [...steps(40, 0.7), ...steps(20, 0.35, 29)], []).beat)).toBeCloseTo(0.7, 1);
  });
  it('fills beats that the model missed in long chords and drops the extra ones', () => {
    const all = steps(40, 0.8);
    const heard = [...all.filter((_, i) => i > 16 || i % 4 === 0), 25.4, 26.2, 27];
    const grid = steadyBeats(curves(34, heard, []), all.filter((_, i) => i > 16 || i % 4 === 0), 1, 32);
    grid.slice(0, 39).forEach((t, i) => expect(Math.abs(t - all[i])).toBeLessThan(0.05));
  });
  it('has beats even when none were heard', () => {
    const grid = steadyBeats({ beat: new Float32Array(200), downbeat: new Float32Array(200) }, [1], 1, 3);
    expect(grid[0]).toBeLessThanOrEqual(1.05);
    expect(grid[grid.length - 1]).toBeGreaterThan(3);
  });
});

describe('bars', () => {
  const beats = steps(48, 0.5);
  it('keeps the length of the bars when a first beat is missed or wrong', () => {
    const down = beats.filter((_, i) => i % 4 === 0 && i !== 12 && i !== 28);
    expect(findBars(beats, curves(30, beats, [...down, beats[18]])).map((b) => b.count)).toEqual(new Array(12).fill(4));
  });
  it('changes the length when the music does', () => {
    const long = steps(108, 0.5);
    const bars = findBars(long, curves(60, long, long.filter((_, i) => (i < 48 ? i % 4 === 0 : i % 3 === 0))));
    expect(bars.map((b) => b.count)).toEqual([...new Array(12).fill(4), ...new Array(20).fill(3)]);
  });
  it('makes an odd bar whole where nothing is played', () => {
    // Five beats, but the last note is held from the second one on.
    const r = evenBars(steps(13, 0.5), [{ first: 0, count: 4 }, { first: 4, count: 5 }, { first: 9, count: 4 }], [1, 1.5, 2, 2.5, 3, 3.5, 5.5, 6, 6.5, 7]);
    expect(r.bars.map((b) => b.count)).toEqual([4, 4, 4]);
    expect(r.beats).toHaveLength(12);
    expect(r.beats[8]).toBeCloseTo(5.5);
  });
  it('fills up a start within a bar', () => {
    const r = evenBars(steps(9, 0.5), [{ first: 0, count: 1 }, { first: 1, count: 4 }, { first: 5, count: 4 }], steps(9, 0.5));
    expect(r.bars.map((b) => b.count)).toEqual([4, 4, 4]);
    expect(r.beats[3]).toBe(1);
  });
});

describe('hands', () => {
  it('gives low chords to the left hand and the tune to the right', () => {
    const groups = groupOnsets([note(0, 1, 41), note(0, 1, 48), note(0.01, 1, 53), note(0.02, 1, 70), note(1, 2, 72), note(2, 3, 74)]);
    expect(groups).toHaveLength(3);
    expect(splitHands(groups)).toEqual([3, 0, 0]);
  });
  it('splits a close chord in the middle, with the top note as the tune', () => {
    const chords = [[53, 56, 60], [49, 56, 61], [51, 56, 60], [51, 56, 58]].flatMap((c, i) => c.map((m) => note(i * 3, i * 3 + 3, m)));
    for (const k of splitHands(groupOnsets(chords))) { expect(k).toBeGreaterThan(0); expect(k).toBeLessThan(3); }
  });
});

describe('key and spelling', () => {
  it('finds the key signature', () => {
    const scale = (root: number, s: number[]) => s.map((x, i) => note(i, i + 1, root + x)).concat(note(9, 12, root), note(9, 12, root + 7));
    expect(findKey(scale(56, [0, 2, 4, 5, 7, 9, 11]))).toEqual({ fifths: -4, mode: 'major' });
    expect(findKey(scale(62, [0, 2, 4, 5, 7, 9, 11]))).toEqual({ fifths: 2, mode: 'major' });
  });
  it('names black keys as the key does', () => {
    expect(spell(61, -4)).toEqual({ step: 'D', alter: -1, octave: 4 });
    expect(spell(61, 3)).toEqual({ step: 'C', alter: 1, octave: 4 });
    expect(spell(59, -6)).toEqual({ step: 'C', alter: -1, octave: 4 });
    expect([inSignature('B', -1), inSignature('F', 1), inSignature('C', 1)]).toEqual([-1, 1, 0]);
  });
});

describe('rhythm', () => {
  it('cuts a beat into as few parts as fit, and never puts two notes in one place', () => {
    expect(divide([0, 0.5], false)).toBe(2);
    expect(divide([0, 0.24, 0.51], false)).toBe(4);
    expect(divide([0, 0.34, 0.66], false)).toBe(3);
    expect(divide([0, 0.34, 0.66], true)).toBe(3);
    expect(divide([0, 0.13, 0.25, 0.38], false)).toBe(8);
  });
  it('calls beats of three eighths compound, but not for one triplet', () => {
    const bars = Array.from({ length: 6 }, (_, i) => ({ first: i * 4, count: 4 }));
    const three = Array.from({ length: 24 }, () => [0, 0.33, 0.67]);
    const two = Array.from({ length: 24 }, (_, i) => (i === 9 ? [0, 0.33, 0.67] : [0, 0.5]));
    expect(compoundBars(three, bars)).toEqual(new Array(6).fill(true));
    expect(compoundBars(two, bars)).toEqual(new Array(6).fill(false));
  });
  it('writes lengths that keep the beats visible', () => {
    const bar = { beats: [0, 24, 48, 72, 96], divisions: [2, 2, 3, 2], compound: false };
    const show = (a: number, b: number) => cut(a, b, bar).map((p) => `${p.type}${p.dot ? '.' : ''}${p.triplet ? '3' : ''}`).join(' ');
    expect(show(0, 96)).toBe('whole');
    expect(show(12, 48)).toBe('eighth quarter');
    expect(show(0, 72)).toBe('half.');
    expect(show(48, 56)).toBe('eighth3');
    expect(show(56, 72)).toBe('quarter3');
    expect(cut(0, 144, { beats: [0, 36, 72, 108, 144], divisions: [3, 3, 3, 3], compound: true })[0]).toMatchObject({ type: 'whole', dot: true });
  });
});

describe('the whole way to sheet music', () => {
  const beats = steps(32, 0.6);
  const down = beats.filter((_, i) => i % 4 === 0);
  const tune = beats.flatMap((t, i) => [note(t, t + 0.28, 72 + (i % 5)), note(t + 0.3, t + 0.58, 74)]);
  const bass = down.flatMap((t) => [note(t, t + 2.3, 41), note(t, t + 2.3, 48)]);
  const score = makeScore([...tune, ...bass], [], curves(24, beats, down));

  it('has 4/4 bars with both hands, at the right places', () => {
    expect(signature(score)).toEqual(new Array(8).fill('4/4'));
    expect(score.bpm).toBe(100);
    expect(score.bars[2].time).toBeCloseTo(beats[8], 1);
    expect(score.staves[0][0]).toHaveLength(64);
    expect(score.staves[1][0].map((c) => c.midis)).toEqual(new Array(8).fill([41, 48]));
    expect(score.staves[0][0][3]).toMatchObject({ at: 36, to: 48, midis: [74] });
  });
  it('fills every bar in every voice', () => {
    const xml = toPianoXml(score);
    expect(wrongBars(xml)).toEqual([]);
    expect(xml.match(/<measure /g)).toHaveLength(8);
    expect(toPianoXml(score, 3).match(/<measure /g)).toHaveLength(3);
    expect(xml).toContain('<staves>2</staves>');
  });
  it('writes 12/8 when the beats have three parts', () => {
    const s = makeScore(beats.flatMap((t, i) => [0, 0.2, 0.4].map((d, k) => note(t + d, t + d + 0.19, 60 + ((i + k) % 7)))), [], curves(24, beats, down));
    expect(signature(s)).toEqual(new Array(8).fill('12/8'));
    expect(wrongBars(toPianoXml(s))).toEqual([]);
  });
  it('brackets a triplet, and puts a note that is held under a moving one in a voice of its own', () => {
    const plain = beats.slice(4).map((t) => note(t, t + 0.55, 72));
    const s = makeScore([...plain, ...[0, 0.2, 0.4].map((d) => note(beats[2] + d, beats[2] + d + 0.19, 74)), note(beats[0], beats[1], 76), note(beats[1], beats[2], 76), note(beats[3], beats[4], 72), note(beats[4], beats[7] + 0.5, 65), ...bass], [], curves(24, beats, down));
    const xml = toPianoXml(s);
    expect(wrongBars(xml)).toEqual([]);
    expect(xml.match(/<tuplet type="start"/g)).toHaveLength(1);
    expect(xml.match(/<tuplet type="stop"/g)).toHaveLength(1);
    expect(s.staves[0][1]).toMatchObject([{ midis: [65] }]);
    expect(xml).toContain('<voice>2</voice>');
  });
  it('survives a single note, random notes and no beats at all', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wild = Array.from({ length: 400 }, () => { const at = random() * 60; return note(at, at + 0.03 + random() * 3, 21 + Math.floor(random() * 88)); });
    const none = { beat: new Float32Array(3200), downbeat: new Float32Array(3200) };
    for (const [notes, c] of [[[note(0.5, 1, 60)], none], [wild, none], [wild, curves(64, steps(90, 0.66), steps(30, 1.98))], [wild, curves(64, wild.map((n) => n.start), [])]] as [PianoNote[], BeatCurves][])
      expect(wrongBars(toPianoXml(makeScore(notes, [{ start: 3, end: 9 }], c)))).toEqual([]);
  });
});

it('writes how hard keys are pressed, and the pedal, into the MIDI file', () => {
  const bytes = [...toMidi([note(0, 0.5, 60, 33)], 120, [{ start: 0, end: 1 }])].slice(37);
  expect(bytes).toEqual([0, 0xb0, 64, 127, 0, 0x90, 60, 33, 0x83, 0x60, 0x80, 60, 0, 0x83, 0x60, 0xb0, 64, 0, 0, 0xff, 0x2f, 0]);
});
