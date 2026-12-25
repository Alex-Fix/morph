import { DetectedNote } from './notes-segment';

/** Sixteenths per bar: the time signature is always 4/4. */
const BAR = 16;
const TYPES: readonly (readonly [length: number, type: string, dot: boolean])[] = [
  [16, 'whole', false], [12, 'half', true], [8, 'half', false], [6, 'quarter', true], [4, 'quarter', false], [3, 'eighth', true], [2, 'eighth', false], [1, '16th', false],
];
const STEPS = 'CCDDEFFGGAAB';
const isSharp = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

/** A piece of a note (or a rest, midi null) inside one bar. */
interface Piece { midi: number | null; length: number; type: string; dot: boolean; tieStop: boolean; tieStart: boolean }

/** One voice on a grid of sixteenths that starts with the first note. A note that lasts into the next one is cut there. */
function toSequence(notes: readonly DetectedNote[], bpm: number): { midi: number | null; length: number }[] {
  const grid = (s: number) => Math.round(((s - notes[0].start) * bpm) / 15);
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
  if (at % BAR) seq.push({ midi: null, length: BAR - (at % BAR) });
  return seq;
}

function toBars(notes: readonly DetectedNote[], bpm: number): Piece[][] {
  const bars: Piece[][] = [];
  let used = BAR;
  for (const s of notes.length ? toSequence(notes, bpm) : [{ midi: null, length: BAR }]) {
    let left = s.length;
    while (left > 0) {
      if (used === BAR) { bars.push([]); used = 0; }
      const [length, type, dot] = TYPES.find(([l]) => l <= Math.min(left, BAR - used))!;
      const first = left === s.length;
      left -= length;
      used += length;
      bars[bars.length - 1].push({ midi: s.midi, length, type, dot, tieStop: s.midi !== null && !first, tieStart: s.midi !== null && left > 0 });
    }
  }
  return bars;
}

/**
 * The melody as MusicXML 4.0: one voice, 4/4, no key signature, sharps only. With `maxBars` only the start is written (for the screen).
 * It holds numbers and fixed words only, so nothing has to be escaped and no file name gets in.
 */
export function toMusicXml(notes: readonly DetectedNote[], bpm: number, maxBars = Infinity): { xml: string; bars: number } {
  const all = toBars(notes, bpm);
  const bars = all.slice(0, maxBars);
  // Mostly below middle C: bass clef.
  const bass = notes.length > 0 && notes.reduce((sum, n) => sum + n.midi, 0) / notes.length < 60;
  const body = bars.map((bar, i) => {
    // The accidentals in force in this bar. They are written out, because some programs show no sharp from <alter> alone.
    const sharp = new Set<string>();
    const pieces = bar.map((p) => {
      if (p.midi === null) {
        const whole = p.length === BAR;
        return `<note><rest${whole ? ' measure="yes"' : ''}/><duration>${p.length}</duration><voice>1</voice>${whole ? '' : `<type>${p.type}</type>${p.dot ? '<dot/>' : ''}`}</note>`;
      }
      const step = STEPS[p.midi % 12];
      const octave = Math.floor(p.midi / 12) - 1;
      const alter = isSharp(p.midi);
      let accidental = '';
      if (!p.tieStop && alter !== sharp.has(step + octave)) {
        accidental = `<accidental>${alter ? 'sharp' : 'natural'}</accidental>`;
        if (alter) sharp.add(step + octave); else sharp.delete(step + octave);
      }
      const ties = [...(p.tieStop ? ['stop'] : []), ...(p.tieStart ? ['start'] : [])];
      return `<note><pitch><step>${step}</step>${alter ? '<alter>1</alter>' : ''}<octave>${octave}</octave></pitch><duration>${p.length}</duration>`
        + ties.map((t) => `<tie type="${t}"/>`).join('')
        + `<voice>1</voice><type>${p.type}</type>${p.dot ? '<dot/>' : ''}${accidental}`
        + (ties.length ? `<notations>${ties.map((t) => `<tied type="${t}"/>`).join('')}</notations>` : '')
        + '</note>';
    });
    const head = i > 0 ? '' : '<attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>'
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
