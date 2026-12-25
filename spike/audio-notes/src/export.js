// Own MIDI and MusicXML writers and a tempo guess: shows how little code the outputs need.
const vlq = (v) => { const b = [v & 127]; while ((v >>= 7)) b.unshift((v & 127) | 128); return b; };
const u32 = (v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

export function toMidi(notes, bpm = 120) {
  const tick = (s) => Math.round((s * bpm * 480) / 60), ev = [];
  for (const n of notes) ev.push([tick(n.start), 1, 0x90, n.midi, 80], [Math.max(tick(n.start) + 1, tick(n.end)), 0, 0x80, n.midi, 0]);
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const us = Math.round(60e6 / bpm), track = [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255];
  let last = 0;
  for (const [t, , s, m, v] of ev) { track.push(...vlq(t - last), s, m, v); last = t; }
  track.push(0, 0xff, 0x2f, 0);
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, ...u32(track.length), ...track]);
}

/** Picks the beat length whose sixteenth grid fits the onsets best, with a pull towards 100 BPM against doubling. */
export function guessTempo(notes) {
  let best = { score: Infinity, bpm: 100 };
  for (let bpm = 60; bpm <= 180; bpm++) {
    const step = 15 / bpm;
    let err = 0;
    for (let i = 1; i < notes.length; i++) { const d = (notes[i].start - notes[i - 1].start) / step; err += Math.abs(d - Math.round(d)); }
    const score = err / Math.max(1, notes.length - 1) + 0.08 * Math.abs(Math.log2(bpm / 100));
    if (score < best.score) best = { score, bpm };
  }
  return best.bpm;
}

const TYPES = [[16, 'whole', 0], [12, 'half', 1], [8, 'half', 0], [6, 'quarter', 1], [4, 'quarter', 0], [3, 'eighth', 1], [2, 'eighth', 0], [1, '16th', 0]];
const NAMES = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];

/** One voice, 4/4, sixteenth grid, ties over bar lines. Overlapping notes are cut at the next onset. */
export function toMusicXml(notes, bpm) {
  const grid = (s) => Math.round((s * bpm) / 15), t0 = notes.length ? grid(notes[0].start) : 0, seq = [];
  let pos = 0;
  notes.forEach((n, i) => {
    const a = Math.max(pos, grid(n.start) - t0);
    let b = Math.max(a + 1, grid(n.end) - t0);
    if (notes[i + 1]) b = Math.min(b, Math.max(a + 1, grid(notes[i + 1].start) - t0));
    if (a > pos) seq.push({ len: a - pos, midi: null });
    seq.push({ len: b - a, midi: n.midi });
    pos = b;
  });
  const bars = [[]];
  let used = 0;
  for (const s of seq) {
    let left = s.len, first = true;
    while (left > 0) {
      const [len, type, dot] = TYPES.find(([l]) => l <= Math.min(left, 16 - used));
      left -= len;
      bars.at(-1).push({ midi: s.midi, len, type, dot, stop: !first, start: left > 0 });
      first = false;
      used += len;
      if (used === 16) { bars.push([]); used = 0; }
    }
  }
  if (bars.length > 1 && !bars.at(-1).length) bars.pop();
  const low = notes.length && notes.reduce((s, n) => s + n.midi, 0) / notes.length < 57;
  // Written accidentals (not only <alter>), or some renderers (Verovio) show no sharp.
  let marked = new Set();
  const note = (x) => {
    let acc = '';
    if (x.midi !== null && !x.stop) {
      const key = `${NAMES[x.midi % 12][0]}${Math.floor(x.midi / 12)}`, sharp = !!NAMES[x.midi % 12][1];
      if (sharp !== marked.has(key)) acc = `<accidental>${sharp ? 'sharp' : 'natural'}</accidental>`;
      if (sharp) marked.add(key); else marked.delete(key);
    }
    const pitch = x.midi === null ? '<rest/>' : `<pitch><step>${NAMES[x.midi % 12][0]}</step>${NAMES[x.midi % 12][1] ? '<alter>1</alter>' : ''}<octave>${Math.floor(x.midi / 12) - 1}</octave></pitch>`;
    const tie = x.midi === null ? [] : [x.stop && 'stop', x.start && 'start'].filter(Boolean);
    return `<note>${pitch}<duration>${x.len}</duration>${tie.map((t) => `<tie type="${t}"/>`).join('')}<type>${x.type}</type>${x.dot ? '<dot/>' : ''}${acc}${tie.length ? `<notations>${tie.map((t) => `<tied type="${t}"/>`).join('')}</notations>` : ''}</note>`;
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list><part id="P1">${bars
    .map((bar, i) => (marked = new Set()) && `<measure number="${i + 1}">${i === 0 ? `<attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${low ? 'F' : 'G'}</sign><line>${low ? 4 : 2}</line></clef></attributes><sound tempo="${bpm}"/>` : ''}${bar.map(note).join('')}</measure>`)
    .join('')}</part></score-partwise>`;
}
