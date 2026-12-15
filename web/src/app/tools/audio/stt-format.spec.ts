import { describe, expect, it } from 'vitest';
import { escapeCue, formatTimestamp, mergeTiny, splitLong, toPlainText, toSegments, toSrt, toVtt, transcriptName, wrapLines } from './stt-format';

describe('formatTimestamp', () => {
  it('pads and uses the right separator', () => {
    expect(formatTimestamp(0, ',')).toBe('00:00:00,000');
    expect(formatTimestamp(3661.5, '.')).toBe('01:01:01.500');
    expect(formatTimestamp(59.123, ',')).toBe('00:00:59,123');
  });
  it('rounds to milliseconds without overflowing the field', () => {
    expect(formatTimestamp(59.9996, ',')).toBe('00:01:00,000');
    expect(formatTimestamp(0.0004, ',')).toBe('00:00:00,000');
  });
  it('handles bad numbers and long recordings', () => {
    expect(formatTimestamp(-3, ',')).toBe('00:00:00,000');
    expect(formatTimestamp(NaN, '.')).toBe('00:00:00.000');
    expect(formatTimestamp(7199.999, '.')).toBe('01:59:59.999');
    expect(formatTimestamp(100 * 3600, '.')).toBe('100:00:00.000');
  });
});

describe('toSegments', () => {
  it('adds the selection start, trims text and drops empty pieces', () => {
    const s = toSegments([{ timestamp: [0, 2], text: '  Hello   world ' }, { timestamp: [2, 3], text: '   ' }, { timestamp: [3, 4.5], text: 'Bye' }], 10);
    expect(s).toEqual([{ start: 10, end: 12, text: 'Hello world' }, { start: 13, end: 14.5, text: 'Bye' }]);
  });
  it('fills a missing end from the next start, or the length of the sound', () => {
    const s = toSegments([{ timestamp: [0, null], text: 'a' }, { timestamp: [4, null], text: 'b' }], 0, 9);
    expect(s.map((x) => [x.start, x.end])).toEqual([[0, 4], [4, 9]]);
    expect(toSegments([{ timestamp: [1, null], text: 'x' }])[0].end).toBe(3);
  });
  it('never ends before it starts or after the sound', () => {
    const s = toSegments([{ timestamp: [5, 3], text: 'a' }, { timestamp: [6, 99], text: 'b' }], 0, 8);
    expect(s[0].end).toBeGreaterThanOrEqual(s[0].start);
    expect(s[1].end).toBe(8);
  });
  it('copes with nothing at all', () => {
    expect(toSegments([])).toEqual([]);
    expect(toSrt([])).toBe('');
    expect(toVtt([])).toBe('WEBVTT\n\n');
    expect(toPlainText([])).toBe('');
  });
});

describe('wrapLines', () => {
  it('wraps at about 42 characters on spaces', () => {
    const lines = wrapLines('The quick brown fox jumps over the lazy dog and keeps running far away');
    expect(lines.every((l) => l.length <= 42)).toBe(true);
    expect(lines.join(' ')).toBe('The quick brown fox jumps over the lazy dog and keeps running far away');
  });
  it('keeps a long word whole and tolerates empty input', () => {
    expect(wrapLines('x'.repeat(60))).toEqual(['x'.repeat(60)]);
    expect(wrapLines('   ')).toEqual([]);
  });
});

describe('mergeTiny and splitLong', () => {
  it('merges a very short cue into its neighbour when they are close', () => {
    const m = mergeTiny([{ start: 0, end: 0.4, text: 'Yes.' }, { start: 0.5, end: 3, text: 'I think so.' }]);
    expect(m).toEqual([{ start: 0, end: 3, text: 'Yes. I think so.' }]);
  });
  it('does not merge across a pause or long cues', () => {
    expect(mergeTiny([{ start: 0, end: 0.4, text: 'a' }, { start: 5, end: 6, text: 'b' }])).toHaveLength(2);
    expect(mergeTiny([{ start: 0, end: 3, text: 'a' }, { start: 3, end: 6, text: 'b' }])).toHaveLength(2);
  });
  it('splits a long cue into two-line cues that share its time', () => {
    const text = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
    const s = splitLong([{ start: 10, end: 16, text }]);
    expect(s.length).toBeGreaterThan(1);
    expect(s[0].start).toBe(10);
    expect(s.at(-1)!.end).toBe(16);
    for (let i = 1; i < s.length; i++) expect(s[i].start).toBeCloseTo(s[i - 1].end);
    expect(s.map((x) => x.text).join(' ')).toBe(text);
    expect(s.every((x) => wrapLines(x.text).length <= 2)).toBe(true);
  });
  it('splits a cue that stays up too long', () => {
    const s = splitLong([{ start: 0, end: 20, text: 'one two three four five six seven eight' }]);
    expect(s.length).toBeGreaterThan(1);
  });
});

describe('SRT and VTT', () => {
  const segs = [{ start: 1, end: 3.5, text: 'Hello there.' }, { start: 4, end: 7.25, text: 'General Kenobi.' }];
  it('writes numbered SRT cues with commas', () => {
    expect(toSrt(segs)).toBe('1\n00:00:01,000 --> 00:00:03,500\nHello there.\n\n2\n00:00:04,000 --> 00:00:07,250\nGeneral Kenobi.\n');
  });
  it('writes VTT with a header and dots', () => {
    expect(toVtt(segs)).toBe('WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nHello there.\n\n00:00:04.000 --> 00:00:07.250\nGeneral Kenobi.\n');
  });
  it('escapes arrows and markup so a cue cannot be broken', () => {
    const t = [{ start: 0, end: 2, text: 'a --> b <i>c</i> & d' }];
    expect(toVtt(t)).toContain('a --&gt; b &lt;i&gt;c&lt;/i&gt; &amp; d');
    expect(toSrt(t)).toContain('a -> b <i>c</i> & d'); // SRT players show entities literally
    for (const out of [toVtt(t), toSrt(t)]) expect(out.match(/-->/g)).toHaveLength(1);
  });
  it('drops cues without any length and sizes cues after escaping', () => {
    expect(toSrt([{ start: 3, end: 3, text: 'gone' }, { start: 3, end: 4, text: 'kept' }])).toBe('1\n00:00:03,000 --> 00:00:04,000\nkept\n');
    const amp = 'AT&T '.repeat(14).trim(); // 69 characters raw, 97 as entities
    const vtt = toVtt([{ start: 0, end: 4, text: amp }]);
    expect(vtt.match(/ --> /g)!.length).toBeGreaterThan(1);
    for (const line of vtt.split('\n').filter((l) => l && !l.includes('-->') && l !== 'WEBVTT')) expect(line.length).toBeLessThanOrEqual(42);
  });
  it('never puts a blank line inside a cue', () => {
    const out = toSrt([{ start: 0, end: 2, text: 'one\n\ntwo' }]);
    expect(out.trim().split('\n\n')).toHaveLength(1);
  });
  it('wraps long cues at 42 characters', () => {
    const out = toSrt([{ start: 0, end: 4, text: 'The quick brown fox jumps over the lazy dog today' }]);
    const body = out.split('\n').slice(2).filter(Boolean);
    expect(body.length).toBe(2);
    expect(body.every((l) => l.length <= 42)).toBe(true);
  });
});

describe('plain text and names', () => {
  it('starts a paragraph after a pause', () => {
    expect(toPlainText([{ start: 0, end: 1, text: 'One.' }, { start: 1.2, end: 2, text: 'Two.' }, { start: 6, end: 7, text: 'Three.' }])).toBe('One. Two.\n\nThree.');
  });
  it('escapes for both formats', () => {
    expect(escapeCue('<b>&', true)).toBe('&lt;b&gt;&amp;');
    expect(escapeCue('<b>&', false)).toBe('<b>&');
    expect(escapeCue('a --> b', false)).toBe('a -> b');
  });
  it('names downloads after the audio file', () => {
    expect(transcriptName('interview.final.mp3', 'srt')).toBe('interview.final.srt');
    expect(transcriptName('.hidden', 'txt')).toBe('.hidden.txt');
    expect(transcriptName('', 'vtt')).toBe('audio.vtt');
  });
});

import { collapseRepeats, stripSpecialTokens } from './stt-format';

describe('special tokens', () => {
  it('removes timestamp and control markers, also doubled', () => {
    expect(stripSpecialTokens('<|0.00|> Hello <|11.00|><|22.00|><|22.00|> world<|endoftext|>')).toBe(' Hello  world');
    expect(toSegments([{ timestamp: [0, 2], text: '<|0.00|> Hi there<|2.00|>' }])[0].text).toBe('Hi there');
    expect(stripSpecialTokens('a < b | c > d')).toBe('a < b | c > d');
  });
});

describe('collapseRepeats', () => {
  const seg = (i: number, text: string) => ({ start: i * 2, end: i * 2 + 2, text });
  it('turns a loop of the same piece into one', () => {
    const out = collapseRepeats(Array.from({ length: 8 }, (_, i) => seg(i, 'Thank you.')));
    expect(out).toEqual([{ start: 0, end: 16, text: 'Thank you.' }]);
  });
  it('keeps a few honest repeats', () => {
    expect(collapseRepeats([seg(0, 'No.'), seg(1, 'No.'), seg(2, 'No.')])).toHaveLength(3);
  });
  it('cuts a repeated phrase inside a piece, but not normal text', () => {
    expect(collapseRepeats([seg(0, 'Bydgoszcz '.repeat(12).trim())])[0].text).toBe('Bydgoszcz');
    expect(collapseRepeats([seg(0, 'Cześć, cześć, cześć, cześć, cześć, cześć, jak się masz?')])[0].text).toBe('Cześć, jak się masz?');
    expect(collapseRepeats([seg(0, 'It was the best of times, it was the worst of times.')])[0].text).toBe('It was the best of times, it was the worst of times.');
  });
});
