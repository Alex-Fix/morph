import { Notation, PLAIN_NOTATION, leadIn, metreOf } from './notes-bars';
import { DetectedNote } from './notes-segment';
import { inSignature, spell } from './piano-key';

const TYPES: readonly (readonly [length: number, type: string, dot: boolean])[] = [
  [24, 'whole', true], [16, 'whole', false], [12, 'half', true], [8, 'half', false], [6, 'quarter', true], [4, 'quarter', false], [3, 'eighth', true], [2, 'eighth', false], [1, '16th', false],
];
const ACCIDENTALS: Record<string, string> = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };

/** A piece of a note (or a rest, midi null) inside one bar. */
interface Piece { midi: number | null; length: number; type: string; dot: boolean; tieStop: boolean; tieStart: boolean }

/** One voice on a grid of sixteenths, with the first note after `lead` of them. A note that lasts into the next one is cut there. */
function toSequence(notes: readonly DetectedNote[], bpm: number, lead: number, bar: number): { midi: number | null; length: number }[] {
  const grid = (s: number) => lead + Math.round(((s - notes[0].start) * bpm) / 15);
  const seq: { midi: number | null; length: number }[] = [];
  let at = 0;
  notes.forEach((n, i) => {
    const from = Math.max(at, grid(n.start));
    let to = Math.max(from + 1, grid(n.end));
    const next = notes[i + 1];
    if (next) to = Math.min(to, Math.max(from + 1, grid(next.start)));
    if (from > at) seq.push({ midi: null, length: from - at });
    seq.push({ midi: n.midi, length: to - from });
    at = to;
  });
  if (at % bar) seq.push({ midi: null, length: bar - (at % bar) });
  return seq;
}

function toBars(notes: readonly DetectedNote[], bpm: number, lead: number, size: number): Piece[][] {
  const bars: Piece[][] = [];
  let used = size;
  for (const s of notes.length ? toSequence(notes, bpm, lead, size) : [{ midi: null, length: size }]) {
    let left = s.length;
    while (left > 0) {
      if (used === size) { bars.push([]); used = 0; }
      const [length, type, dot] = TYPES.find(([l]) => l <= Math.min(left, size - used))!;
      const first = left === s.length;
      left -= length;
      used += length;
      bars[bars.length - 1].push({ midi: s.midi, length, type, dot, tieStop: s.midi !== null && !first, tieStart: s.midi !== null && left > 0 });
    }
  }
  return bars;
}

/**
 * The melody as MusicXML 4.0, one voice. With `maxBars` only the start is written (for the screen).
 * It holds numbers and fixed words only, so nothing has to be escaped and no file name gets in.
 */
export function toMusicXml(notes: readonly DetectedNote[], bpm: number, notation: Notation = PLAIN_NOTATION, maxBars = Infinity): { xml: string; bars: number } {
  const { fifths } = notation;
  const metre = metreOf(notation.time);
  const size = metre.sixteenths;
  const all = toBars(notes, bpm, leadIn(notation), size);
  const bars = all.slice(0, maxBars);
  // Mostly below middle C: bass clef.
  const bass = notes.length > 0 && notes.reduce((sum, n) => sum + n.midi, 0) / notes.length < 60;
  const body = bars.map((bar, i) => {
    // The accidentals in force in this bar. They are written out, because some programs show no sharp from <alter> alone.
    const now = new Map<string, number>();
    const pieces = bar.map((p) => {
      if (p.midi === null) {
        const whole = p.length === size;
        return `<note><rest${whole ? ' measure="yes"' : ''}/><duration>${p.length}</duration><voice>1</voice>${whole ? '' : `<type>${p.type}</type>${p.dot ? '<dot/>' : ''}`}</note>`;
      }
      const { step, alter, octave } = spell(p.midi, fifths);
      const line = step + octave;
      let accidental = '';
      if (!p.tieStop && alter !== (now.get(line) ?? inSignature(step, fifths))) {
        accidental = `<accidental>${ACCIDENTALS[alter]}</accidental>`;
        now.set(line, alter);
      }
      const ties = [...(p.tieStop ? ['stop'] : []), ...(p.tieStart ? ['start'] : [])];
      return `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch><duration>${p.length}</duration>`
        + ties.map((t) => `<tie type="${t}"/>`).join('')
        + `<voice>1</voice><type>${p.type}</type>${p.dot ? '<dot/>' : ''}${accidental}`
        + (ties.length ? `<notations>${ties.map((t) => `<tied type="${t}"/>`).join('')}</notations>` : '')
        + '</note>';
    });
    const head = i > 0 ? '' : '<attributes><divisions>4</divisions><key><fifths>' + fifths + `</fifths></key><time><beats>${metre.top}</beats><beat-type>${metre.bottom}</beat-type></time>`
      + `<clef><sign>${bass ? 'F' : 'G'}</sign><line>${bass ? 4 : 2}</line></clef></attributes>`
      + `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>`;
    const end = i === all.length - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : '';
    return `<measure number="${i + 1}">${head}${pieces.join('')}${end}</measure>`;
  });
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    + '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n'
    + '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>'
    + `<part id="P1">${body.join('')}</part></score-partwise>\n`;
  return { xml, bars: all.length };
}
