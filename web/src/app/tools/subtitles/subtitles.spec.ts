import { DICTS } from '../../core/i18n/test-dicts';
import { describe, expect, it } from 'vitest';
import { decodeSubtitleBytes } from './subtitle-encoding';
import { assTextToPlain, detectFormat, parseSubtitles } from './subtitle-parse';
import { NO_ADJUST, adjustCues, checkCues, fpsFactor, syncFactor } from './subtitle-timing';
import { MAX_CUES, SubFormat, SubtitleError, formatAssClock, formatClock, parseClock, parseTimestamp, stripTags } from './subtitle-types';
import { outputName, vttText, writeSubtitles } from './subtitle-write';
import { firstTime, leftArea, lossNotice, parseNumber, statsInputExt } from './subtitle-page-logic';

const SRT = '1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\n<i>World</i>\nsecond line\n';
const VTT = 'WEBVTT\n\nNOTE a comment\nstill note\n\nSTYLE\n::cue { color: red }\n\nintro\n00:01.000 --> 00:02.500 align:start\nHello\n\n00:03.000 --> 00:04.000\n<i>World</i>\nsecond line\n';
const ASS = `[Script Info]
Title: x
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize
Style: Default,Arial,20

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,Hello
Comment: 0,0:00:02.00,0:00:02.50,Default,,0,0,0,,ignored
Dialogue: 0,0:00:03.00,0:00:04.00,Default,,0,0,0,,{\\i1}World{\\i0}\\Nsecond line
`;

const texts = (t: string) => parseSubtitles(t).cues.map((c) => [c.start, c.end, c.text]);
const EXPECTED = [[1000, 2500, 'Hello'], [3000, 4000, '<i>World</i>\nsecond line']];

describe('timestamps', () => {
  it('reads comma and dot separators, optional hours and short fractions', () => {
    expect(parseTimestamp('00:00:01,500')).toBe(1500);
    expect(parseTimestamp('01:02.5')).toBe(62_500);
    expect(parseTimestamp('1:02:03.05')).toBe(3_723_050);
    expect(parseTimestamp('0:00:01')).toBe(1000);
  });
  it('rejects garbage and out of range parts', () => {
    for (const bad of ['', 'abc', '00:60:00,000', '00:00:61,000', '1', '00:00:01,', '00:00:01,1234', '12:34:56:78', '-00:00:01,000', 'x'.repeat(40)]) expect(parseTimestamp(bad)).toBeNull();
  });
  it('reads seconds or clock text for the sync fields', () => {
    expect(parseClock('62,5')).toBe(62_500);
    expect(parseClock('1:00')).toBe(60_000);
    expect(parseClock('nope')).toBeNull();
  });
  it('writes each format with its own separator and precision', () => {
    expect(formatClock(3_723_456, ',')).toBe('01:02:03,456');
    expect(formatClock(1500, '.')).toBe('00:00:01.500');
    expect(formatAssClock(3_723_456)).toBe('1:02:03.46');
    expect(formatClock(-5, ',')).toBe('00:00:00,000');
  });
});

describe('format detection', () => {
  it('tells the three formats apart by content, not by name', () => {
    expect(detectFormat(SRT)).toBe('srt');
    expect(detectFormat(VTT)).toBe('vtt');
    expect(detectFormat(ASS)).toBe('ass');
    expect(detectFormat('﻿WEBVTT')).toBe('vtt');
    expect(detectFormat('just some text')).toBeNull();
  });
});

describe('SRT parsing', () => {
  it('reads cues with several text lines and tags', () => expect(texts(SRT)).toEqual(EXPECTED));
  it('tolerates a BOM, CRLF, missing numbers, dots, extra blank lines and no final newline', () => {
    const t = '﻿\r\n\r\n00:00:01.000 --> 00:00:02.500\r\nHello\r\n\r\n\r\n\r\n3\r\n00:00:03,000 --> 00:00:04,000\r\n<i>World</i>\r\nsecond line';
    expect(texts(t)).toEqual(EXPECTED);
  });
  it('keeps a cue number that follows text without a blank line out of the text', () => {
    expect(texts('1\n00:00:01,000 --> 00:00:02,000\nHi\n2\n00:00:03,000 --> 00:00:04,000\nBye')).toEqual([[1000, 2000, 'Hi'], [3000, 4000, 'Bye']]);
  });
  it('keeps cues that have no text', () => {
    expect(texts('1\n00:00:01,000 --> 00:00:02,000\n\n2\n00:00:03,000 --> 00:00:04,000\nBye')).toEqual([[1000, 2000, ''], [3000, 4000, 'Bye']]);
  });
  it('reports lines that are not subtitles', () => {
    const d = parseSubtitles('junk here\n1\n00:00:01,000 --> 00:00:02,000\nHi');
    expect(d.notices).toEqual([{ text: '1 line was not a subtitle and was skipped.' }]);
  });
  it('reports cues that end before they start', () => {
    expect(parseSubtitles('1\n00:00:05,000 --> 00:00:02,000\nHi').notices.map((n) => n.text)).toContain('1 subtitle ends before it starts.');
  });
});

describe('WebVTT parsing', () => {
  it('skips the header, NOTE and STYLE blocks, ids and cue settings, and accepts times without hours', () => expect(texts(VTT)).toEqual(EXPECTED));
  it('accepts times with hours', () => expect(texts('WEBVTT\n\n01:00:01.000 --> 01:00:02.000\nx')).toEqual([[3_601_000, 3_602_000, 'x']]));
  it('ignores header lines under WEBVTT', () => expect(texts('WEBVTT - title\nKind: captions\nLanguage: en\n\n00:01.000 --> 00:02.000\nx')).toEqual([[1000, 2000, 'x']]));
});

describe('ASS parsing', () => {
  it('reads Dialogue lines, ignores Comment lines, and turns \\N and italic tags into plain text', () => expect(texts(ASS)).toEqual(EXPECTED));
  it('keeps commas inside the text field', () => {
    const d = parseSubtitles(`[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,Bob,0,0,0,,Well, yes, of course,\\Nreally`);
    expect(d.cues[0].text).toBe('Well, yes, of course,\nreally');
  });
  it('follows the column order given by Format, also for SSA with Marked', () => {
    const d = parseSubtitles('[Events]\nFormat: Marked, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: Marked=0,0:00:01.00,0:00:02.00,*Default,NTP,0000,0000,0000,,Hi, there');
    expect(d.cues.map((c) => [c.start, c.end, c.text])).toEqual([[1000, 2000, 'Hi, there']]);
  });
  it('uses the default column order when Format is missing', () => {
    expect(parseSubtitles('[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,Hi').cues[0].text).toBe('Hi');
  });
  it('sorts events by start time', () => {
    const d = parseSubtitles('[Events]\nDialogue: 0,0:00:05.00,0:00:06.00,D,,0,0,0,,b\nDialogue: 0,0:00:01.00,0:00:02.00,D,,0,0,0,,a');
    expect(d.cues.map((c) => c.text)).toEqual(['a', 'b']);
  });
  it('strips override tags but not words that look like tags, and handles an unclosed brace', () => {
    expect(assTextToPlain('{\\an8\\pos(10,20)\\blur2\\fad(1,2)}Top {\\b1}bold{\\b0} {\\shad3}x')).toBe('Top <b>bold</b> x');
    expect(assTextToPlain('a { b \\N c')).toBe('a { b\nc');
  });
  it('closes tags that are still open at the end', () => expect(assTextToPlain('{\\i1}slanted')).toBe('<i>slanted</i>'));
  it('skips Dialogue lines with bad times and says so', () => {
    const d = parseSubtitles('[Events]\nDialogue: 0,bad,0:00:02.00,D,,0,0,0,,x\nDialogue: 0,0:00:01.00,0:00:02.00,D,,0,0,0,,y');
    expect(d.cues).toHaveLength(1);
    expect(d.notices).toEqual([{ text: '1 line was not a subtitle and was skipped.' }]);
  });
});

describe('writing and round trips', () => {
  const FORMATS: SubFormat[] = ['srt', 'vtt', 'ass'];
  it('writes SRT with numbers and comma times', () => {
    expect(writeSubtitles(parseSubtitles(VTT).cues, 'srt')).toBe('1\n00:00:01,000 --> 00:00:02,500\nHello\n\n2\n00:00:03,000 --> 00:00:04,000\n<i>World</i>\nsecond line\n');
  });
  it('writes VTT with a header and dot times', () => {
    expect(writeSubtitles(parseSubtitles(SRT).cues, 'vtt')).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n00:00:03.000 --> 00:00:04.000\n<i>World</i>\nsecond line\n');
  });
  it('writes ASS with a default style, \\N breaks and italic overrides', () => {
    const out = writeSubtitles(parseSubtitles(SRT).cues, 'ass');
    expect(out).toContain('[V4+ Styles]');
    expect(out).toContain('Style: Default,');
    expect(out).toContain('Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,Hello');
    expect(out).toContain('{\\i1}World{\\i0}\\Nsecond line');
  });
  it('uses CRLF when asked', () => expect(writeSubtitles(parseSubtitles(SRT).cues, 'srt', { eol: 'crlf' })).toContain('\r\n'));
  it('does not let text end a cue early or break the file', () => {
    const cues = [{ id: 0, start: 0, end: 1000, text: 'a\n\n\nb --> c {x}' }];
    expect(writeSubtitles(cues, 'srt')).toBe('1\n00:00:00,000 --> 00:00:01,000\na\nb --> c {x}\n');
    expect(writeSubtitles(cues, 'vtt')).not.toContain('b -->');
    expect(writeSubtitles(cues, 'ass')).toContain(',,a\\Nb --> c (x)');
  });
  for (const from of FORMATS) for (const to of FORMATS) {
    it(`keeps times and text going ${from} to ${to} and back`, () => {
      const src = { srt: SRT, vtt: VTT, ass: ASS }[from];
      const mid = writeSubtitles(parseSubtitles(src).cues, to);
      expect(parseSubtitles(mid).format).toBe(to);
      expect(texts(writeSubtitles(parseSubtitles(mid).cues, from))).toEqual(EXPECTED);
    });
  }
  it('rounds to centiseconds for ASS', () => {
    const out = writeSubtitles([{ id: 0, start: 1234, end: 5678, text: 'x' }], 'ass');
    expect(out).toContain('0:00:01.23,0:00:05.68');
  });
  it('raises an end that is before the start', () => expect(writeSubtitles([{ id: 0, start: 5000, end: 1000, text: 'x' }], 'srt')).toContain('00:00:05,000 --> 00:00:05,000'));
});

describe('file names', () => {
  it('replaces the subtitle extension and keeps a language suffix', () => {
    expect(outputName('Movie.en.srt', 'vtt')).toBe('Movie.en.vtt');
    expect(outputName('Show.S01E02.ass', 'srt')).toBe('Show.S01E02.srt');
    expect(outputName('notes.txt', 'srt')).toBe('notes.srt');
  });
  it('falls back to subtitles and removes path parts', () => {
    expect(outputName(null, 'ass')).toBe('subtitles.ass');
    expect(outputName('', 'srt')).toBe('subtitles.srt');
    expect(outputName('../../etc/passwd.srt', 'vtt')).toBe('_.._etc_passwd.vtt');
    expect(outputName('a\u0000b.srt', 'vtt')).toBe('a_b.vtt');
  });
});

describe('timing changes', () => {
  const cues = parseSubtitles(SRT).cues;
  const adj = (o: Partial<typeof NO_ADJUST>) => adjustCues(cues, { ...NO_ADJUST, ...o });
  it('shifts later and earlier', () => {
    expect(adj({ shiftMs: 1500 }).cues.map((c) => [c.start, c.end])).toEqual([[2500, 4000], [4500, 5500]]);
    expect(adj({ shiftMs: -500 }).cues.map((c) => c.start)).toEqual([500, 2500]);
  });
  it('clamps at zero and warns with the number of cues', () => {
    const r = adj({ shiftMs: -2000 });
    expect(r.cues.map((c) => [c.start, c.end])).toEqual([[0, 500], [1000, 2000]]);
    expect(r.notices).toEqual([{ text: '1 subtitle would start before 0:00 and was set to 0:00.' }]);
  });
  it('does not change the input', () => { adj({ shiftMs: 99 }); expect(cues[0].start).toBe(1000); });
  it('computes the 23.976 to 25 fps factor and applies it', () => {
    expect(fpsFactor(23.976, 25)).toBeCloseTo(0.95904, 5);
    expect(fpsFactor(0, 25)).toBeNull();
    const r = adj({ stretch: { kind: 'factor', factor: fpsFactor(24, 25)! } });
    expect(r.cues[0].start).toBe(960);
  });
  it('refuses a factor that is out of range', () => {
    const r = adj({ stretch: { kind: 'factor', factor: 0 } });
    expect(r.cues[0].start).toBe(1000);
    expect(r.notices).toHaveLength(1);
  });
  it('syncs the first and last start to two chosen times', () => {
    const r = adj({ stretch: { kind: 'sync', firstAt: 10_000, lastAt: 70_000 } });
    expect(r.cues[0].start).toBe(10_000);
    expect(r.cues[1].start).toBe(70_000);
    expect(r.cues[0].end).toBe(10_000 + 1500 * 30);
  });
  it('explains when sync is impossible', () => {
    expect(syncFactor(cues.slice(0, 1), 0, 10)).toBeNull();
    expect(syncFactor(cues, 5000, 5000)).toBeNull();
    expect(adj({ stretch: { kind: 'sync', firstAt: 9, lastAt: 1 } }).notices).toHaveLength(1);
  });
  it('strips tags of every kind when asked', () => {
    expect(stripTags('<i>a</i> <font color="#fff">b</font> <c.x>c</c> <v Bob>d <00:00:01.000>e {\\an8}f')).toBe('a b c d e f');
    expect(stripTags('1 < 2 and 3 > 2')).toBe('1 < 2 and 3 > 2');
    expect(adj({ stripTags: true }).cues[1].text).toBe('World\nsecond line');
  });
  it('removes empty cues when asked', () => {
    const c = [...cues, { id: 9, start: 5000, end: 6000, text: ' ' }];
    expect(adjustCues(c, { ...NO_ADJUST, dropEmpty: true }).cues).toHaveLength(2);
  });
  it('warns about overlaps and empty cues', () => {
    const c = [{ id: 0, start: 0, end: 3000, text: 'a' }, { id: 1, start: 2000, end: 4000, text: '' }, { id: 2, start: 5000, end: 6000, text: 'c' }];
    expect(checkCues(c).map((n) => n.text)).toEqual(['1 subtitle has no text.', '1 subtitle overlaps the one before it.']);
    expect(checkCues(cues)).toEqual([]);
  });
});

describe('encoding', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it('reads UTF-8 with and without a BOM', () => {
    expect(decodeSubtitleBytes(enc('héllo')).text).toBe('héllo');
    expect(decodeSubtitleBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...enc('héllo')]))).toMatchObject({ text: 'héllo', encoding: 'utf-8', guessed: false });
  });
  it('reads UTF-16 with a BOM in both byte orders', () => {
    const le = new Uint8Array([0xff, 0xfe, 0x68, 0x00, 0xe9, 0x00]);
    const be = new Uint8Array([0xfe, 0xff, 0x00, 0x68, 0x00, 0xe9]);
    expect(decodeSubtitleBytes(le)).toMatchObject({ text: 'hé', encoding: 'utf-16le' });
    expect(decodeSubtitleBytes(be)).toMatchObject({ text: 'hé', encoding: 'utf-16be' });
  });
  it('reads UTF-16 without a BOM when it is clearly UTF-16', () => {
    const b = new Uint8Array([...'1\n00:00:01,000'].flatMap((ch) => [ch.charCodeAt(0), 0]));
    expect(decodeSubtitleBytes(b).encoding).toBe('utf-16le');
  });
  it('falls back to windows-1252 and says it guessed, and lets the person choose windows-1251', () => {
    const bytes = new Uint8Array([0x63, 0x61, 0x66, 0xe9]); // "café" in windows-1252
    expect(decodeSubtitleBytes(bytes)).toMatchObject({ text: 'café', encoding: 'windows-1252', guessed: true });
    const cyr = new Uint8Array([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]);
    expect(decodeSubtitleBytes(cyr, 'windows-1251')).toMatchObject({ text: 'Привет', encoding: 'windows-1251', guessed: false });
  });
  it('counts characters that could not be read', () => {
    expect(decodeSubtitleBytes(enc('a�b'), 'utf-8').badChars).toBe(1);
  });
});

describe('bad and hostile input', () => {
  const fails = (t: string) => { try { parseSubtitles(t); return null; } catch (e) { return e instanceof SubtitleError ? e.message : 'OTHER'; } };
  it('gives a plain message for empty, unrelated and binary text', () => {
    expect(fails('')).toBe('There is nothing to convert yet.');
    expect(fails('hello world')).toBe('This does not look like SRT, WebVTT or ASS subtitles.');
    expect(fails('\u0000\u0001\u0002 --> �')).toBe('This does not look like SRT, WebVTT or ASS subtitles.');
    expect(fails('WEBVTT\n\nnothing')).toBe('No subtitles were found in this text.');
    expect(fails('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text')).toBe('No subtitles were found in this text.');
  });
  it('rejects input over 5 MB', () => expect(fails('x'.repeat(5 * 1024 * 1024 + 1))).toBe('This file is too large for this page (limit 5 MB).'));
  it('stops at the cue limit', () => {
    const many = Array.from({ length: MAX_CUES + 5 }, (_, i) => `00:00:01,000 --> 00:00:02,000\nx${i}\n`).join('\n');
    expect(fails(many)).toBe('There are too many subtitles in this file.');
  });
  it('never throws something else on garbage', () => {
    const junk = ['-->', ' --> ', '1\n-->\n', '00:00:01,000 -->', '[Events]\nDialogue:', '[Events]\nDialogue: ,,,,,,,,,', 'WEBVTT\n\n\n\n', '{{{{\\\\\\}}}}', '\uD800', '[Events]\nFormat: Text\nDialogue: x'];
    for (const j of junk) expect(fails(j)).not.toBe('OTHER');
  });
  it('handles long adversarial lines quickly', () => {
    const n = 200_000;
    const cases = [
      '1\n' + '0'.repeat(n) + ' --> ' + '0'.repeat(n) + '\nx',
      '1\n00:00:01,000 --> 00:00:02,000\n' + '<'.repeat(n),
      '1\n00:00:01,000 --> 00:00:02,000\n' + '<a'.repeat(n),
      '1\n00:00:01,000 --> 00:00:02,000\n' + '{\\'.repeat(n),
      '[Events]\nDialogue: ' + ','.repeat(n),
      '[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,D,,0,0,0,,' + '{'.repeat(n),
      '[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,D,,0,0,0,,' + '{\\i1}'.repeat(n / 5),
      'WEBVTT\n\n' + 'NOTE '.repeat(n / 5) + '\n' + ':'.repeat(n) + '-->' + ':'.repeat(n),
      '\n'.repeat(n) + '1\n00:00:01,000 --> 00:00:02,000\nx',
    ];
    const t0 = Date.now();
    for (const c of cases) {
      try { const d = parseSubtitles(c); stripTags(d.cues[0]?.text ?? ''); writeSubtitles(d.cues, 'ass'); } catch (e) { expect(e).toBeInstanceOf(SubtitleError); }
    }
    expect(Date.now() - t0).toBeLessThan(3000);
  });
});

describe('texts for a count of one', () => {
  // These reach i18n.t through a notice, so the general dictionary test cannot see them.
  it('exist in all 8 languages', () => {
    const one = (o: { text: string }) => o.text;
    const cue = (start: number, end: number, text = 'x') => ({ id: 0, start, end, text });
    const texts = [
      ...parseSubtitles('1\n00:00:05,000 --> 00:00:02,000\nHi\n\nstray text').notices.map(one),
      ...adjustCues([cue(1000, 5000), cue(1000, 1500)], { ...NO_ADJUST, shiftMs: -2000 }).notices.map(one),
      ...checkCues([cue(0, 5000), cue(1000, 2000, '')]).map(one),
    ];
    expect(texts).toHaveLength(6);
    for (const [lang, dict] of Object.entries(DICTS)) if (lang !== 'en') for (const t of texts) expect(dict?.[t], `${lang}: ${t}`).toBeTruthy();
    expect(checkCues([cue(0, 9, ''), cue(10, 20, '')])).toEqual([{ text: '{n} subtitles have no text.', params: { n: 2 } }]);
  });
});

describe('review fixes', () => {
  const cue = (start: number, end: number, text = 'x') => ({ id: 0, start, end, text });

  it('parseNumber is strict, short and finite', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber('-.5')).toBe(-0.5);
    expect(parseNumber('+2')).toBe(2);
    for (const bad of ['', ' ', '1e5', '1.2.3', '--1', '.', '-', 'abc', '1'.repeat(13), '99999999', 'Infinity']) expect(parseNumber(bad)).toBeNull();
    expect(parseNumber('9'.repeat(5000) + 'x')).toBeNull();
  });

  it('statsInputExt only reports known extensions', () => {
    expect(statsInputExt('Movie.SRT', 'vtt')).toBe('srt');
    expect(statsInputExt('secret-name.mkv', 'ass')).toBe('ass');
    expect(statsInputExt('weird.passwd1', 'srt')).toBe('srt');
    expect(statsInputExt(null, 'vtt')).toBe('vtt');
  });

  it('firstTime records an action once', () => {
    const seen = new Set<string>();
    expect(firstTime(seen, 'copy:srt')).toBe(true);
    expect(firstTime(seen, 'copy:srt')).toBe(false);
    expect(firstTime(seen, 'download:srt')).toBe(true);
  });

  it('leftArea ignores moves into a child', () => {
    const inside = {};
    const area = { contains: (n: unknown) => n === inside };
    expect(leftArea(area, inside)).toBe(false);
    expect(leftArea(area, null)).toBe(true);
    expect(leftArea(area, {})).toBe(true);
  });

  it('adjustCues never outputs NaN or Infinity', () => {
    for (const shiftMs of [NaN, Infinity, -Infinity, 1e15]) {
      const r = adjustCues([cue(1000, 2000)], { ...NO_ADJUST, shiftMs });
      expect(r.cues[0]).toMatchObject({ start: 1000, end: 2000 });
      expect(r.notices.length).toBe(1);
    }
    const f = adjustCues([cue(1000, 2000)], { ...NO_ADJUST, stretch: { kind: 'factor', factor: NaN } });
    expect(f.cues[0].start).toBe(1000);
    expect(syncFactor([cue(0, 1), cue(Infinity, 2)], 0, 10)).toBeNull();
    expect(syncFactor([cue(0, 1), cue(5, 6)], 0, Infinity)).toBeNull();
  });

  it('shift clamp counts clamped starts and removes cues that end before 0:00', () => {
    const r = adjustCues([cue(1000, 5000), cue(1000, 1500), cue(9000, 9500)], { ...NO_ADJUST, shiftMs: -2000 });
    expect(r.cues.map((c) => [c.start, c.end])).toEqual([[0, 3000], [7000, 7500]]);
    expect(r.notices).toEqual([
      { text: '1 subtitle would start before 0:00 and was set to 0:00.' },
      { text: '1 subtitle ended before 0:00 and was removed.' },
    ]);
  });

  it('strip tags shows in the adjusted cues', () => {
    const r = adjustCues([cue(0, 1, '<i>a</i> <v Bob>b</v>')], { ...NO_ADJUST, stripTags: true });
    expect(r.cues[0].text).toBe('a b');
  });

  it('forced encoding skips any BOM', () => {
    const b = new Uint8Array([0xef, 0xbb, 0xbf, 0x61]);
    for (const f of ['windows-1252', 'utf-16le', 'utf-8']) expect(decodeSubtitleBytes(b, f).text.startsWith('\uFEFF')).toBe(false);
    expect(decodeSubtitleBytes(b, 'windows-1252').text).toBe('a');
  });

  it('ASS drawings are dropped and drawing-only cues skipped', () => {
    expect(assTextToPlain('Hi {\\p1}m 0 0 l 10 0 10 10{\\p0}there')).toBe('Hi there');
    const doc = parseSubtitles('[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\p1}m 0 0 l 5 5{\\p0}\nDialogue: 0,0:00:03.00,0:00:04.00,Default,,0,0,0,,Real\n');
    expect(doc.cues.map((c) => c.text)).toEqual(['Real']);
  });

  it('flags VTT and ASS features that the same format does not keep', () => {
    expect(parseSubtitles(VTT).lossy).toBe(true);
    expect(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\n<v Bob>Hi</v> <c.x>a</c>\n').lossy).toBe(false);
    expect(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n').lossy).toBe(false);
    expect(parseSubtitles(ASS).lossy).toBe(true);
    expect(parseSubtitles(SRT).lossy).toBe(false);
    const doc = parseSubtitles(VTT);
    expect(lossNotice(doc, 'vtt').length).toBe(1);
    expect(lossNotice(doc, 'srt').length).toBe(0);
  });

  it('VTT output keeps voice and class tags and escapes the rest', () => {
    expect(vttText('<v Bob>Hi</v> <c.loud>x</c>')).toBe('<v Bob>Hi</v> <c.loud>x</c>');
    expect(vttText('Tom & Jerry < 3 &amp; <font color="red">z</font>')).toBe('Tom &amp; Jerry &lt; 3 &amp; z');
    const out = writeSubtitles([{ id: 0, start: 0, end: 1000, text: 'A & B <i>c</i>' }], 'vtt');
    expect(out).toContain('A &amp; B <i>c</i>');
    const rt = parseSubtitles(writeSubtitles(parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000\n<v Bob>Hi</v>\n').cues, 'vtt'));
    expect(rt.cues[0].text).toBe('<v Bob>Hi</v>');
  });

  it('writes CRLF line endings when asked', () => {
    const out = writeSubtitles([cue(0, 1000, 'a')], 'srt', { eol: 'crlf' });
    expect(out).toContain('\r\n');
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
  });
});
