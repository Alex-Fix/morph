import { describe, expect, it } from 'vitest';
import { noteName, noteTime, notesFileName, range, rollOf, toList } from './notes-format';
import { toMidi } from './notes-midi';
import { PLAIN_NOTATION, metreOf } from './notes-bars';
import { toMusicXml } from './notes-musicxml';
import { DetectedNote } from './notes-segment';
import { guessTempo, readBpm } from './notes-tempo';

/** Notes given in beats at 120 (half a second each). */
const melody = (...parts: [midi: number, from: number, beats: number][]): DetectedNote[] => parts.map(([midi, from, beats]) => ({ midi, start: from / 2, end: (from + beats) / 2 }));
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const all = (d: ParentNode, s: string) => [...d.querySelectorAll(s)];
const text = (d: ParentNode, s: string) => all(d, s).map((e) => e.textContent);

describe('names and times', () => {
  it('writes names with letters, sharps and the octave of middle C as 4', () => {
    expect([60, 61, 69, 30, 96, 59].map(noteName)).toEqual(['C4', 'C#4', 'A4', 'F#1', 'C7', 'B3']);
    expect(noteTime(62.349)).toBe('1:02.35');
    expect(noteTime(0)).toBe('0:00.00');
    expect(range(melody([60, 0, 1], [72, 1, 1], [55, 2, 1]))).toEqual({ low: 55, high: 72 });
  });
  it('lists the notes with the place in the whole file', () => {
    expect(toList(melody([60, 0, 1], [61, 1, 0.5]), ['Start', 'Length', 'Note'], 60)).toBe('Start\tLength\tNote\n1:00.00\t0.50\tC4\n1:00.50\t0.25\tC#4\n');
    expect(notesFileName('My song.final.mp3', 'mid')).toBe('My song.final.mid');
    expect(notesFileName('.mp3', 'txt')).toBe('.mp3.txt');
  });
  it('places the piano roll: later to the right, higher further up', () => {
    const r = rollOf(melody([60, 0, 1], [67, 2, 1]), 12, 3);
    expect(r.bars[1].x).toBeGreaterThan(r.bars[0].x);
    expect(r.bars[1].y).toBeLessThan(r.bars[0].y);
    expect(r.lines.map((l) => l.name)).toContain('C4');
    expect(r.marks.map((m) => m.label)).toEqual(['0:05', '0:10']);
    for (const b of r.bars) { expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y).toBeLessThan(r.height); }
  });
});

describe('toMidi', () => {
  it('writes one track, byte for byte', () => {
    expect(Array.from(toMidi(melody([60, 0, 1], [62, 1, 1]), 120), (b) => b.toString(16).padStart(2, '0')).join(' ')).toBe([
      '4d 54 68 64 00 00 00 06 00 00 00 01 01 e0', '4d 54 72 6b 00 00 00 2b',
      '00 ff 51 03 07 a1 20', '00 ff 58 04 04 02 18 08', '00 ff 59 02 00 00',
      '00 90 3c 50', '83 60 80 3c 00', '00 90 3e 50', '83 60 80 3e 00', '00 ff 2f 00',
    ].join(' '));
  });
  it('says the time signature and the key', () => {
    const bytes = [...toMidi(melody([60, 0, 1]), 120, [], metreOf('6/8'), { fifths: -3, mode: 'minor' })];
    expect(bytes.slice(29, 43)).toEqual([0, 0xff, 0x58, 4, 6, 3, 36, 8, 0, 0xff, 0x59, 2, 253, 1]);
  });
  it('ends a note before the same note starts again, and gives a tiny note a length', () => {
    const bytes = [...toMidi([{ midi: 60, start: 0, end: 0.5 }, { midi: 60, start: 0.5, end: 0.5001 }], 120)].slice(43);
    expect(bytes).toEqual([0, 0x90, 60, 80, 0x83, 0x60, 0x80, 60, 0, 0, 0x90, 60, 80, 1, 0x80, 60, 0, 0, 0xff, 0x2f, 0]);
  });
});

describe('toMusicXml', () => {
  it('writes well-formed bars that are all full', () => {
    const notes = Array.from({ length: 60 }, (_, i): [number, number, number] => [50 + (i * 5) % 24, i * 1.3, 0.4 + (i % 7) / 3]);
    const d = parse(toMusicXml(melody(...notes), 97).xml);
    expect(d.querySelector('parsererror')).toBeNull();
    expect(d.documentElement.getAttribute('version')).toBe('4.0');
    const bars = all(d, 'measure');
    expect(bars.length).toBeGreaterThan(5);
    for (const b of bars) expect(text(b, 'duration').reduce((s, x) => s + Number(x), 0)).toBe(16);
    expect(bars.map((b) => b.getAttribute('number'))).toEqual(bars.map((_, i) => String(i + 1)));
    // The order that the format asks for.
    for (const n of all(d, 'note')) expect([...n.children].map((c) => c.tagName).filter((t) => t !== 'tie')).toEqual(['pitch', 'rest', 'duration', 'voice', 'type', 'dot', 'accidental', 'notations'].filter((t) => n.querySelector(`:scope > ${t}`)));
  });
  it('starts with the first note and writes gaps as rests', () => {
    const d = parse(toMusicXml(melody([60, 8, 1], [62, 10, 2]), 120).xml);
    expect(all(d, 'note').map((n) => (n.querySelector('rest') ? 'rest ' : `${n.querySelector('step')!.textContent} `) + n.querySelector('type')!.textContent)).toEqual(['C quarter', 'rest quarter', 'D half']);
    expect(text(d, 'per-minute')).toEqual(['120']);
  });
  it('ties a note over the bar line', () => {
    const d = parse(toMusicXml(melody([60, 0, 3], [66, 3, 2]), 120).xml);
    const tied = all(d, 'note').filter((n) => n.querySelector('tie'));
    expect(tied.map((n) => n.querySelector('tie')!.getAttribute('type'))).toEqual(['start', 'stop']);
    expect(all(d, 'tied')).toHaveLength(2);
    // The sharp is written once: the second half is the same note.
    expect(text(d, 'accidental')).toEqual(['sharp']);
  });
  it('writes a sharp once per bar, takes it back with a natural and writes it again in the next bar', () => {
    const d = parse(toMusicXml(melody([66, 0, 1], [66, 1, 1], [65, 2, 1], [78, 3, 1], [66, 4, 1]), 120).xml);
    expect(all(d, 'note').filter((n) => n.querySelector('pitch')).map((n) => n.querySelector('accidental')?.textContent ?? '')).toEqual(['sharp', '', 'natural', 'sharp', 'sharp']);
  });
  it('uses the bass clef for a low voice', () => {
    expect(text(parse(toMusicXml(melody([40, 0, 1]), 120).xml), 'sign')).toEqual(['F']);
    expect(text(parse(toMusicXml(melody([64, 0, 1]), 120).xml), 'sign')).toEqual(['G']);
    expect(text(parse(toMusicXml(melody([55, 0, 1], [60, 1, 1], [62, 2, 1]), 120).xml), 'sign')).toEqual(['F']);
  });
  it('can stop after a number of bars and then ends without a final bar line', () => {
    const notes = melody(...Array.from({ length: 40 }, (_, i): [number, number, number] => [60, i, 1]));
    const part = toMusicXml(notes, 120, PLAIN_NOTATION, 3);
    expect(part.bars).toBe(10);
    expect(all(parse(part.xml), 'measure')).toHaveLength(3);
    expect(all(parse(part.xml), 'barline')).toHaveLength(0);
    expect(all(parse(toMusicXml(notes, 120).xml), 'barline')).toHaveLength(1);
  });
  it('writes the time signature with whole bars, and an upbeat after rests', () => {
    const d = parse(toMusicXml(melody(...Array.from({ length: 9 }, (_, i): [number, number, number] => [60, i, 1])), 120, { time: '6/8', upbeat: 1, fifths: 0 }).xml);
    expect([text(d, 'beats'), text(d, 'beat-type')]).toEqual([['6'], ['8']]);
    for (const b of all(d, 'measure')) expect(text(b, 'duration').reduce((s, x) => s + Number(x), 0)).toBe(12);
    expect(all(d, 'note').slice(0, 2).map((n) => [!!n.querySelector('rest'), n.querySelector('duration')!.textContent])).toEqual([[true, '8'], [false, '4']]);
  });
  it('spells the notes for the key and leaves out what the key signature says', () => {
    const flats = parse(toMusicXml(melody([63, 0, 1], [70, 1, 1], [64, 2, 1], [66, 3, 1]), 120, { ...PLAIN_NOTATION, fifths: -3 }).xml);
    expect(text(flats, 'fifths')).toEqual(['-3']);
    expect(all(flats, 'note').map((n) => n.querySelector('step')!.textContent + (n.querySelector('alter')?.textContent ?? '') + (n.querySelector('accidental') ? '!' : ''))).toEqual(['E-1', 'B-1', 'E!', 'G-1!']);
  });
  it('writes a bar of rest for no notes', () => {
    expect(all(parse(toMusicXml([], 100).xml), 'rest[measure=yes]')).toHaveLength(1);
  });
});

describe('tempo', () => {
  it('finds a plain beat, or its half or double', () => {
    const bpm = guessTempo(melody([60, 0, 1], [62, 1, 1], [64, 2, 0.5], [65, 2.5, 0.5], [67, 3, 2], [60, 5, 1]));
    expect([60, 120]).toContain(bpm);
    expect(guessTempo([])).toBe(100);
    expect(guessTempo(melody([60, 0, 1]))).toBe(100);
  });
  it('does not take slow quarters for dotted notes of a faster tempo', () => {
    let at = 0;
    const slow = [1, 1, 0.5, 0.5, 2, 1, 1, 1].map((d) => ({ midi: 60, start: at, end: (at += d) }));
    expect(guessTempo(slow)).toBe(60);
  });
  it('gives the tempo, its half or its double for plain and dotted rhythms from 60 to 170', () => {
    const rhythms = [[1, 1, 0.5, 0.5, 2, 1, 1, 1], [1, 1, 1, 1, 1, 1, 2], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1], [1.5, 0.5, 1, 1, 1.5, 0.5, 2], [0.5, 1, 0.5, 1, 1, 0.5, 0.5, 1], [2, 1, 2, 1, 1, 1, 1, 3]];
    for (const rhythm of rhythms) for (let bpm = 60; bpm <= 170; bpm += 5) {
      let at = 0;
      const ratio = guessTempo([...rhythm, ...rhythm].map((d) => ({ midi: 60, start: at, end: (at += (d * 60) / bpm) }))) / bpm;
      expect(Math.min(...[0.5, 1, 2].map((x) => Math.abs(ratio / x - 1))), `${rhythm} at ${bpm}: ${ratio}`).toBeLessThan(0.04);
    }
  });
  it('reads whole tempos in the allowed range', () => {
    expect(['120', ' 90 ', 88.4, '30', '300'].map(readBpm)).toEqual([120, 90, 88, 30, 300]);
    expect(['', 'fast', '29', '301', null, NaN, '1e9'].map(readBpm)).toEqual([null, null, null, null, null, null, null]);
  });
});
