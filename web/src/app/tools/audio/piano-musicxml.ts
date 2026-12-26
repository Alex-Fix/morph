import { inSignature, spell } from './piano-key';
import { Bar, Chord, DOTTED, PianoScore, QUARTER } from './piano-score';

const VALUES: readonly (readonly [length: number, type: string, dot: boolean])[] = [
  [144, 'whole', true], [96, 'whole', false], [72, 'half', true], [48, 'half', false], [36, 'quarter', true], [24, 'quarter', false], [18, 'eighth', true], [12, 'eighth', false], [9, '16th', true], [6, '16th', false], [3, '32nd', false],
];
/** Three in the time of two: the length of one, and how it is written. */
const TRIPLETS: readonly (readonly [number, string])[] = [[16, 'quarter'], [8, 'eighth'], [4, '16th'], [2, '32nd']];
const ACCIDENTALS: Record<string, string> = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };

/** A piece of a note or rest with one written length. */
export interface Piece { at: number; length: number; type: string; dot: boolean; triplet: boolean; beat: number }

/** Cuts `[from, to)` of a bar into lengths that can be written, so that the beats stay visible. */
export function cut(from: number, to: number, bar: Pick<Bar, 'beats' | 'divisions' | 'compound'>): Piece[] {
  const pieces: Piece[] = [];
  const { beats } = bar;
  let at = from;
  while (at < to) {
    let beat = beats.length - 2;
    while (beat > 0 && beats[beat] > at) beat--;
    const start = beats[beat];
    const end = beats[beat + 1];
    const onBeat = at === start;
    const inBeat = Math.min(to, end) - at;
    const triplet = !bar.compound && bar.divisions[beat] % 3 === 0 && !(onBeat && to >= end) && ((at - start) % 6 !== 0 || (at + inBeat - start) % 6 !== 0);
    let length: number;
    let type: string;
    let dot = false;
    if (triplet) [length, type] = TRIPLETS.find(([l]) => l <= inBeat) ?? [inBeat, '32nd'];
    else {
      const found = VALUES.find(([l]) => {
        if (l <= inBeat) return true;
        // Over several beats: from a strong beat, and up to the start of another.
        return onBeat && l <= to - at && beats.includes(at + l) && (beat % 2 === 0 || l <= 2 * (end - start));
      });
      [length, type, dot] = found ?? [inBeat, '32nd', false];
    }
    pieces.push({ at, length, type, dot, triplet, beat });
    at += length;
  }
  return pieces;
}

const written = (p: Piece, accidental = '') => `<type>${p.type}</type>${p.dot ? '<dot/>' : ''}${accidental}`
  + (p.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '');

/** One written note, chord or rest of a voice. */
interface Item { piece: Piece; chord: Chord | null; /** Takes time, but nothing is shown. */ quiet: boolean; first: boolean; last: boolean }

/** Marks the first and last of the notes that share a "3". */
function tuplets(items: readonly Item[]): string[] {
  const same = (a: Item | undefined, b: Item) => a?.piece.triplet && b.piece.triplet && !a.quiet && a.piece.beat === b.piece.beat;
  return items.map((x, i) => {
    if (x.quiet) return '';
    const before = same(items[i - 1], x);
    const after = same(items[i + 1], x);
    return before === after ? '' : after ? '<tuplet type="start" bracket="yes"/>' : before ? '<tuplet type="stop"/>' : '';
  });
}

const timeOf = (bar: Bar): [number, number] => (bar.compound ? [bar.divisions.length * 3, 8] : [bar.divisions.length, 4]);
const mean = (c: readonly Chord[]) => { const all = c.flatMap((x) => x.midis); return all.reduce((a, b) => a + b, 0) / Math.max(1, all.length); };

/** The signs in front of the notes of one staff in one bar, in the order they are read. */
function accidentals(bar: Bar, chords: readonly Chord[], fifths: number): Map<Chord, Map<number, string>> {
  const now = new Map<string, number>();
  const out = new Map<Chord, Map<number, string>>();
  for (const c of [...chords].sort((a, b) => a.at - b.at)) {
    const own = new Map<number, string>();
    if (c.at >= bar.from) for (const midi of c.midis) {
      const { step, alter, octave } = spell(midi, fifths);
      const line = step + octave;
      if (alter !== (now.get(line) ?? inSignature(step, fifths))) own.set(midi, `<accidental>${ACCIDENTALS[alter]}</accidental>`);
      now.set(line, alter);
    }
    out.set(c, own);
  }
  return out;
}

/** Everything that one voice writes in a bar, from its start to its end. */
function itemsOf(bar: Bar, chords: readonly Chord[], quiet: (from: number, to: number) => boolean): Item[] {
  const length = bar.to - bar.from;
  const items: Item[] = [];
  const add = (from: number, to: number, chord: Chord | null) => {
    const hidden = !chord && quiet(from, to);
    const pieces: Piece[] = !chord && !hidden && from === 0 && to === length ? [{ at: 0, length, type: '', dot: false, triplet: false, beat: 0 }] : cut(from, to, bar);
    pieces.forEach((piece, i) => items.push({ piece, chord, quiet: hidden, first: i === 0, last: i === pieces.length - 1 }));
  };
  let at = 0;
  for (const c of chords) {
    const from = Math.max(at, c.at - bar.from);
    const to = Math.min(length, c.to - bar.from);
    if (from > at) add(at, from, null);
    if (to > from) add(from, to, c);
    at = Math.max(at, to);
  }
  if (at < length) add(at, length, null);
  return items;
}

function staffXml(score: PianoScore, bar: Bar, staff: 0 | 1): string {
  const { fifths } = score.key;
  const length = bar.to - bar.from;
  const voices = score.staves[staff].map((v) => v.filter((c) => c.at < bar.to && c.to > bar.from));
  const signs = accidentals(bar, voices.flat(), fifths);
  const two = voices[1].length > 0;
  const heldAbove = two && mean(voices[1]) > mean(voices[0]);
  const parts = voices.map((chords, v) => {
    if (v === 1 && !two) return '';
    const head = `<voice>${staff * 4 + v + 1}</voice>`;
    const place = `<staff>${staff + 1}</staff>`;
    const stem = two ? `<stem>${(v === 1) === heldAbove ? 'up' : 'down'}</stem>` : '';
    // A rest next to a note that is held in the other voice says nothing.
    const items = itemsOf(bar, chords, (from, to) => v === 1 || voices[1].some((c) => c.at - bar.from <= from && c.to - bar.from >= to));
    const marks = tuplets(items);
    return items.map(({ piece: p, chord: c, quiet, first, last }, i) => {
      if (quiet) return `<forward><duration>${p.length}</duration>${head}${place}</forward>`;
      const tuplet = marks[i] ? `<notations>${marks[i]}</notations>` : '';
      if (!c) return `<note><rest${p.type ? '' : ' measure="yes"'}/><duration>${p.length}</duration>${head}${p.type ? written(p) : ''}${place}${tuplet}</note>`;
      const ties = [...(!first || c.at < bar.from ? ['stop'] : []), ...(!last || c.to > bar.to ? ['start'] : [])];
      return c.midis.map((midi, n) => {
        const { step, alter, octave } = spell(midi, fifths);
        const notations = ties.map((t) => `<tied type="${t}"/>`).join('') + (n === 0 ? marks[i] : '');
        return `<note>${n ? '<chord/>' : ''}<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${p.length}</duration>`
          + ties.map((t) => `<tie type="${t}"/>`).join('') + head + written(p, first ? signs.get(c)?.get(midi) : '') + stem + place
          + (notations ? `<notations>${notations}</notations>` : '') + '</note>';
      }).join('');
    }).join('');
  });
  return parts[0] + (two ? `<backup><duration>${length}</duration></backup>${parts[1]}` : '');
}

/**
 * The score as MusicXML 4.0 for piano, two staves. With `maxBars` only the start is written (for the screen).
 * It holds numbers and fixed words only, so nothing has to be escaped and no file name gets in.
 */
export function toPianoXml(score: PianoScore, maxBars = Infinity): string {
  const { fifths, mode } = score.key;
  const lefts = score.staves[1].flat();
  // A left hand that stays high reads better with the treble clef.
  const low = lefts.length && mean(lefts) > 63 ? '<sign>G</sign><line>2</line>' : '<sign>F</sign><line>4</line>';
  let time = '';
  const body = score.bars.slice(0, maxBars).map((bar, i) => {
    const [beats, type] = timeOf(bar);
    const signature = `<time><beats>${beats}</beats><beat-type>${type}</beat-type></time>`;
    let head = '';
    if (i === 0) {
      head = `<attributes><divisions>${QUARTER}</divisions><key><fifths>${fifths}</fifths>${mode ? `<mode>${mode}</mode>` : ''}</key>${signature}<staves>2</staves>`
        + `<clef number="1"><sign>G</sign><line>2</line></clef><clef number="2">${low}</clef></attributes>`
        + `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>${bar.compound ? '<beat-unit-dot/>' : ''}<per-minute>${score.bpm}</per-minute></metronome></direction-type><staff>1</staff><sound tempo="${Math.round((score.bpm * (bar.compound ? DOTTED : QUARTER)) / QUARTER)}"/></direction>`;
    } else if (signature !== time) head = `<attributes>${signature}</attributes>`;
    time = signature;
    const end = i === score.bars.length - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : '';
    return `<measure number="${i + 1}">${head}${staffXml(score, bar, 0)}<backup><duration>${bar.to - bar.from}</duration></backup>${staffXml(score, bar, 1)}${end}</measure>`;
  });
  return '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    + '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n'
    + '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>'
    + `<part id="P1">${body.join('')}</part></score-partwise>\n`;
}
