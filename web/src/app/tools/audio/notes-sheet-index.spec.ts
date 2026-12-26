import { describe, expect, it } from 'vitest';
import { Placed, placeMelody } from './notes-bars';
import { toMusicXml } from './notes-musicxml';
import { DetectedNote } from './notes-segment';
import { BarBox, DrawnNote, barAtPoint, indexSheet, soundingAt, writtenMelody, writtenPiano } from './notes-sheet-index';
import { STAFF } from './notes-staff';
import { TestBed } from '@angular/core/testing';
import { toPianoXml } from './piano-musicxml';
import { PianoNote } from './piano-notes';
import { makeScore } from './piano-score';
import { BEAT_FPS } from './piano-grid';

const drawn = (voice: number, at: number, midi: number): DrawnNote => ({ voice, at, midi, head: () => undefined });
const parts = (n: { parts: readonly DrawnNote[] } | undefined) => n?.parts.map((p) => p.at);

describe('finding the notes on the sheet', () => {
  it('gives a melody note all its tied parts, and nothing of the note after it', () => {
    const placed: Placed[] = [{ midi: 60, at: 12, to: 20, late: 0 }, { midi: 60, at: 20, to: 24, late: 0 }];
    const notes = [{ midi: 60, start: 3, end: 5 }, { midi: 60, start: 5, end: 6 }];
    const index = indexSheet(writtenMelody(placed, notes), [drawn(1, 72, 60), drawn(1, 96, 60), drawn(1, 120, 60), drawn(1, 120, 62)]);
    expect(index.map((n) => [n.start, n.end, parts(n)])).toEqual([[3, 5, [72, 96]], [5, 6, [120]]]);
  });
  it('tells the staves and voices of a piano apart, and takes the times from the recording', () => {
    const chord = (at: number, to: number, midi: number, time: number) => ({ at, to, midis: [midi], times: [time] });
    const staves = [[[chord(0, 24, 60, 1.02), chord(24, 48, 60, 1.6)], [chord(0, 96, 60, 1.03)]], [[chord(0, 48, 60, 1)], []]] as Parameters<typeof writtenPiano>[0]['staves'];
    const notes = [{ midi: 60, start: 1.02, end: 1.5 }, { midi: 60, start: 1.6, end: 1.62 }, { midi: 60, start: 1.03, end: 3 }, { midi: 60, start: 1, end: 2 }];
    const index = indexSheet(writtenPiano({ staves }, notes), [drawn(1, 0, 60), drawn(1, 24, 60), drawn(2, 0, 60), drawn(5, 0, 60), drawn(5, 24, 60)]);
    expect(index.map((n) => [n.start, n.parts.map((p) => `${p.voice}:${p.at}`)])).toEqual([[1, ['5:0', '5:24']], [1.02, ['1:0']], [1.03, ['2:0']], [1.6, ['1:24']]]);
    expect(index[3].end).toBeCloseTo(1.75); // long enough to be seen
  });
  it('knows which keys are down at a time', () => {
    const index = indexSheet(writtenMelody([{ midi: 60, at: 0, to: 4, late: 0 }, { midi: 62, at: 4, to: 8, late: 0 }], [{ midi: 60, start: 1, end: 2 }, { midi: 62, start: 2, end: 3 }]), [drawn(1, 0, 60), drawn(1, 24, 62)]);
    expect([0.9, 1, 1.99, 2, 3].map((t) => soundingAt(index, t).length)).toEqual([0, 1, 1, 1, 0]);
  });
  it('leaves out the early note of the bar after the repeated ones', () => {
    const index = indexSheet(writtenMelody([{ midi: 60, at: 0, to: 4, late: 0 }, { midi: 62, at: 4, to: 8, late: 0 }], [{ midi: 60, start: 1, end: 2.1 }, { midi: 62, start: 1.95, end: 3 }]), [drawn(1, 0, 60), drawn(1, 24, 62)]);
    expect(soundingAt(index, 1.97).map((n) => n.start)).toEqual([1, 1.95]);
    expect(soundingAt(index, 1.97, 1.95).map((n) => n.start)).toEqual([1]);
  });
  it('leaves out notes that were not drawn', () => {
    expect(indexSheet(writtenMelody([{ midi: 60, at: 0, to: 4, late: 0 }], [{ midi: 60, start: 0, end: 1 }]), [])).toEqual([]);
  });
  it('finds the bar at a point: the line first, then the place in it', () => {
    const box = (x: number, y: number, line: number): BarBox => ({ x, y, width: 100, height: 50, line });
    const bars = [box(0, 0, 0), box(100, 0, 0), box(0, 100, 1), undefined, box(100, 100, 1)];
    expect([[50, 20], [150, 20], [900, 40], [50, 90], [150, 500]].map(([x, y]) => barAtPoint(bars, x, y))).toEqual([0, 1, 1, 2, 4]);
    expect(barAtPoint([], 1, 1)).toBeNull();
  });
});

/** With OpenSheetMusicDisplay itself: an update that changes its objects fails here. */
describe('the drawing of the real library', () => {
  async function draw(xml: string) {
    const host = document.createElement('div');
    Object.defineProperty(host, 'offsetWidth', { value: 900 });
    document.body.append(host);
    const staff = await TestBed.inject(STAFF)(host);
    await staff.load(xml);
    staff.render(0.85);
    return { host, drawing: staff.drawn() };
  }
  const tune = (n: number, step: number): DetectedNote[] => Array.from({ length: n }, (_, i) => ({ start: 0.5 + i * step + (i > 20 ? 6 : 0), end: 0.5 + (i + (i % 7 === 3 ? 1.9 : 0.9)) * step + (i > 20 ? 6 : 0), midi: 60 + ((i * 5) % 14) }));

  it('has every bar and every note of a melody, over silent bars and with an upbeat', async () => {
    const notes = tune(60, 0.37);
    for (const notation of [{ time: '4/4', upbeat: 1, fifths: -3 }, { time: '6/8', upbeat: 0, fifths: 2 }] as const) {
      const { xml, bars } = toMusicXml(notes, 100, notation);
      const { drawing, host } = await draw(xml);
      expect(drawing.bars).toHaveLength(bars);
      expect(drawing.bars.every((b) => b && b.width > 0 && b.height > 0)).toBe(true);
      const index = indexSheet(writtenMelody(placeMelody(notes, 100, notation), notes), drawing.notes);
      expect(index).toHaveLength(notes.length);
      expect(index.every((n) => n.parts.every((p) => p.head()))).toBe(true);
      expect(new Set(index.flatMap((n) => n.parts)).size).toBe(drawing.notes.length);
      host.remove();
    }
  }, 30_000);

  it('has every note of a piano, in two voices and tied over bar lines', async () => {
    const beat = 0.6;
    const notes: PianoNote[] = [];
    for (let i = 0; i < 48; i++) {
      notes.push({ start: 1 + i * beat, end: 1 + (i + 0.9) * beat, midi: 72 + ((i * 3) % 8), velocity: 70 });
      if (i % 4 === 0) notes.push({ start: 1 + i * beat, end: 1 + (i + 3.9) * beat, midi: 60, velocity: 70 }, { start: 1 + i * beat, end: 1 + (i + 1.9) * beat, midi: 43, velocity: 60 });
      if (i % 4 === 3) notes.push({ start: 1 + i * beat, end: 1 + (i + 2) * beat, midi: 48, velocity: 60 });
    }
    notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
    const curve = (every: number) => { const v = new Float32Array(Math.ceil(33 * BEAT_FPS)).fill(0.02); for (let i = 0; i < 48; i += every) v[Math.round((1 + i * beat) * BEAT_FPS)] = 0.95; return v; };
    const score = makeScore(notes, [], { beat: curve(1), downbeat: curve(4) });
    const written = writtenPiano(score, notes);
    expect(written).toHaveLength(notes.length);
    expect(new Set(written.map((w) => w.voice)).size).toBeGreaterThan(2);
    const { drawing, host } = await draw(toPianoXml(score));
    expect(drawing.bars).toHaveLength(score.bars.length);
    const index = indexSheet(written, drawing.notes);
    expect(index).toHaveLength(notes.length);
    expect(index.every((n) => n.parts.every((p) => p.head()))).toBe(true);
    expect(index.some((n) => n.parts.length > 1)).toBe(true);
    expect(new Set(index.flatMap((n) => n.parts)).size).toBe(drawing.notes.length);
    host.remove();
  }, 30_000);

  it('has one head of its own for each note of a chord, the higher note further up, and lets them end one by one', async () => {
    const beat = 0.6;
    // Notes a second apart are drawn on both sides of the stem; the keys of a chord are let go one after the other.
    const chords = [[60, 64, 67], [62, 64, 71], [65, 67, 69, 72], [60, 61, 67]];
    const notes: PianoNote[] = Array.from({ length: 16 }, (_, i) => chords[i % 4].map((midi, k) => ({ start: 1 + i * beat, end: 1 + (i + 0.6 + 0.1 * k) * beat, midi, velocity: 70 }))).flat();
    const curve = (every: number) => { const v = new Float32Array(Math.ceil(14 * BEAT_FPS)).fill(0.02); for (let i = 0; i < 16; i += every) v[Math.round((1 + i * beat) * BEAT_FPS)] = 0.95; return v; };
    const score = makeScore(notes, [], { beat: curve(1), downbeat: curve(4) });
    const { drawing, host } = await draw(toPianoXml(score));
    const index = indexSheet(writtenPiano(score, notes), drawing.notes);
    expect(index).toHaveLength(notes.length);
    const heads = index.map((n) => n.parts[0].head()!);
    expect(new Set(heads).size).toBe(notes.length);
    const height = (h: Element) => Number(/M[\d.-]+[ ,]([\d.-]+)/.exec(h.getAttribute('d')!)![1]);
    for (let i = 0; i < 16; i++) {
      const chord = index.filter((n) => Math.abs(n.start - (1 + i * beat)) < 0.01);
      const midi = (n: (typeof chord)[number]) => n.parts[0].midi;
      const sorted = [...chord].sort((a, b) => midi(a) - midi(b));
      // In one staff only: the hands have their own.
      for (const voice of [1, 5]) {
        const ys = sorted.filter((n) => n.parts[0].voice === voice).map((n) => height(n.parts[0].head()!));
        expect(ys).toEqual([...ys].sort((a, b) => b - a));
      }
      expect([0.1, 0.65, 0.75].map((t) => soundingAt(index, 1 + (i + t) * beat).length)).toEqual([chord.length, chord.length - 1, chord.length - 2]);
    }
    host.remove();
  }, 30_000);
  it('has bars as high as everything in their line, and lines that do not overlap', async () => {
    const notes = tune(40, 0.5).map((n, i) => ({ ...n, midi: i % 9 === 0 ? 93 : i % 9 === 5 ? 48 : n.midi }));
    const { drawing, host } = await draw(toMusicXml(notes, 120).xml);
    const lines = [...new Map(drawing.bars.map((b) => [b!.line, b!])).values()];
    expect(lines.length).toBeGreaterThan(1);
    // More than the staff (4 units) with 10 units of notes over and under it.
    expect(lines[0].height).toBeGreaterThan(10 * 10 * 0.85);
    lines.slice(1).forEach((b, i) => expect(b.y).toBeGreaterThanOrEqual(lines[i].y + lines[i].height - 12));
    host.remove();
  }, 30_000);
});
