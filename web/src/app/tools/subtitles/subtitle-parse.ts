import { ASS_DEFAULT_STYLE, Cue, MAX_CUES, MAX_INPUT, MAX_TIMING_LINE, Notice, SubFormat, SubtitleDoc, SubtitleError, counted, parseTimestamp } from './subtitle-types';

const NOT_SUBTITLES = 'This does not look like SRT, WebVTT or ASS subtitles.';

const skippedLines = (n: number): Notice => counted(n, '1 line was not a subtitle and was skipped.', '{n} lines were not subtitles and were skipped.');

const splitLines = (text: string): string[] => text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);

/** Guesses the format from the content (the file extension is not trusted). Returns null when nothing fits. */
export function detectFormat(text: string): SubFormat | null {
  const lines = splitLines(text.length > 200_000 ? text.slice(0, 200_000) : text);
  const first = lines.find((l) => l.trim() !== '') ?? '';
  if (/^WEBVTT(?:[ \t]|$)/.test(first)) return 'vtt';
  for (let i = 0; i < Math.min(lines.length, 400); i++) {
    const l = lines[i].trim().toLowerCase();
    if (l === '[script info]' || l === '[events]' || l === '[v4+ styles]' || l === '[v4 styles]') return 'ass';
  }
  for (let i = 0; i < Math.min(lines.length, 2000); i++) {
    if (timing(lines[i]) !== null) return 'srt';
  }
  return null;
}

/** `start --> end [settings]` as milliseconds, or null when the line is not a timing line. `settings` is true when cue settings follow. */
function timing(line: string): { start: number; end: number; settings: boolean } | null {
  if (line.length > MAX_TIMING_LINE) return null;
  const at = line.indexOf('-->');
  if (at < 1) return null;
  const start = parseTimestamp(line.slice(0, at).trim());
  const rest = line.slice(at + 3).trim();
  const sp = rest.search(/\s/);
  const end = parseTimestamp(sp < 0 ? rest : rest.slice(0, sp));
  return start === null || end === null ? null : { start, end, settings: sp >= 0 && rest.slice(sp).trim() !== '' };
}

/** WebVTT text with markup the VTT writer does not keep as it is: tags other than i b u s v c, and timestamp tags. */
export const hasUnkeptVttMarkup = (text: string): boolean => /<\/?(?![ibus]>|[vc][\s.>])[A-Za-z]|<\d{1,2}:\d/.test(text);

const finish = (format: SubFormat, cues: Cue[], notices: Notice[], lossy = false): SubtitleDoc => {
  const backwards = cues.filter((c) => c.end < c.start).length;
  if (backwards) notices.push(counted(backwards, '1 subtitle ends before it starts.', '{n} subtitles end before they start.'));
  return { format, cues, notices, lossy };
};

/** Parses SRT and WebVTT, which share one block layout. */
function parseBlocks(lines: string[], format: 'srt' | 'vtt'): SubtitleDoc {
  const cues: Cue[] = [];
  const notices: Notice[] = [];
  let cur: { start: number; end: number; settings: boolean; text: string[] } | null = null;
  let skippedBlock = false;
  let skipped = 0;
  let lossy = false;
  const flush = () => {
    if (!cur) return;
    const text = cur.text.join('\n').trim();
    if (format === 'vtt' && (cur.settings || hasUnkeptVttMarkup(text))) lossy = true;
    cues.push({ id: cues.length, start: cur.start, end: cur.end, text });
    cur = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = timing(line);
    if (t) {
      // A cue number that follows text without a blank line belongs to the next cue.
      if (cur && cur.text.length > 0 && /^\d{1,9}$/.test(cur.text[cur.text.length - 1].trim())) cur.text.pop();
      flush();
      if (cues.length >= MAX_CUES) throw new SubtitleError('There are too many subtitles in this file.');
      cur = { ...t, text: [] };
      skippedBlock = false;
      continue;
    }
    if (line.trim() === '') { flush(); skippedBlock = false; continue; }
    if (cur) { cur.text.push(line.trim()); continue; }
    if (skippedBlock) continue;
    const trimmed = line.trim();
    if (format === 'vtt' && /^WEBVTT(?:[ \t]|$)/.test(trimmed)) { skippedBlock = true; continue; }
    if (format === 'vtt' && /^(NOTE|STYLE|REGION)(?:[ \t]|$)/.test(trimmed)) {
      if (!trimmed.startsWith('NOTE')) lossy = true;
      skippedBlock = true;
      continue;
    }
    // A cue number or id sits right above its timing line; anything else outside a cue is ignored and counted.
    if (/^\d{1,9}$/.test(trimmed) || (i + 1 < lines.length && timing(lines[i + 1]) !== null)) continue;
    skipped++;
  }
  flush();
  if (skipped) notices.push(skippedLines(skipped));
  return finish(format, cues, notices, lossy);
}

/** Override tags that are turned into <i> <b> <u> <s>; any other tag in a block is dropped (and counts as formatting that is not kept). */
const OVERRIDE = /\\(?:([ibus])(\d+)|p(\d+))(?![A-Za-z])/g;

/**
 * ASS and SSA override blocks to plain text: \i \b \u \s become <i> <b> <u> <s>; every other tag is dropped.
 * Text between {\p1} (or higher) and {\p0} is vector drawing, not text, and is dropped. `drawing` says some was.
 */
export function assToPlain(raw: string): { text: string; drawing: boolean; tags: boolean } {
  let out = '';
  const open = { i: false, b: false, u: false, s: false };
  let noClose = false;
  let drawing = false;
  let hadDrawing = false;
  let tags = false;
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '{' && !noClose) {
      const close = raw.indexOf('}', i + 1);
      if (close < 0) noClose = true;
      else {
        const block = raw.slice(i + 1, close);
        let known = 0;
        for (const m of block.matchAll(OVERRIDE)) {
          known += m[0].length;
          if (m[3] !== undefined) { drawing = Number(m[3]) > 0; if (drawing) hadDrawing = true; continue; }
          const k = m[1] as keyof typeof open;
          const on = Number(m[2]) > 0;
          if (on !== open[k]) { out += on ? `<${k}>` : `</${k}>`; open[k] = on; }
        }
        if (block.replace(/\s/g, '').length > known) tags = true;
        i = close + 1;
        continue;
      }
    }
    if (ch === '\\' && i + 1 < raw.length) {
      const n = raw[i + 1];
      if (n === 'N' || n === 'n') { if (!drawing) out += '\n'; i += 2; continue; }
      if (n === 'h') { if (!drawing) out += ' '; i += 2; continue; }
    }
    if (!drawing) out += ch;
    i++;
  }
  for (const k of ['s', 'u', 'b', 'i'] as const) if (open[k]) out += `</${k}>`;
  return { text: out.split('\n').map((l) => l.trim()).join('\n').trim(), drawing: hadDrawing, tags };
}

export const assTextToPlain = (raw: string): string => assToPlain(raw).text;

const SSA_DEFAULT = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];

function parseAss(lines: string[]): SubtitleDoc {
  const cues: Cue[] = [];
  const notices: Notice[] = [];
  let inEvents = false;
  let cols = SSA_DEFAULT;
  let bad = 0;
  let lossy = false;
  let inStyles = false;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('[')) {
      const low = t.toLowerCase();
      inEvents = low === '[events]';
      inStyles = low === '[v4+ styles]' || low === '[v4 styles]';
      continue;
    }
    if (inStyles && /^style\s*:/i.test(t) && t !== ASS_DEFAULT_STYLE) lossy = true;
    if (!inEvents) continue;
    const colon = t.indexOf(':');
    if (colon < 0) continue;
    const key = t.slice(0, colon).toLowerCase();
    const value = t.slice(colon + 1).replace(/^\s+/, '');
    if (key === 'format') {
      const names = value.split(',').map((c) => c.trim().toLowerCase());
      cols = names.length > 2 && names.includes('start') && names.includes('end') ? names : SSA_DEFAULT;
      continue;
    }
    if (key !== 'dialogue') continue;
    // Only the first columns are split on commas; everything after them is the text, which may contain commas.
    const textAt = cols.indexOf('text') < 0 ? cols.length - 1 : cols.indexOf('text');
    const fields: string[] = [];
    let from = 0;
    for (let c = 0; c < textAt; c++) {
      const comma = value.indexOf(',', from);
      if (comma < 0) break;
      fields.push(value.slice(from, comma));
      from = comma + 1;
    }
    const start = parseTimestamp(fields[cols.indexOf('start')]?.trim() ?? '');
    const end = parseTimestamp(fields[cols.indexOf('end')]?.trim() ?? '');
    if (fields.length < textAt || start === null || end === null) { bad++; continue; }
    if (cues.length >= MAX_CUES) throw new SubtitleError('There are too many subtitles in this file.');
    const plain = assToPlain(value.slice(from));
    // Layer, style, margins, effect or positioning tags are not written back.
    const col = (n: string) => (fields[cols.indexOf(n)] ?? '').trim();
    if (plain.tags || (col('style') !== '' && col('style').toLowerCase() !== 'default') || (col('layer') !== '' && Number(col('layer')) !== 0)
      || col('effect') !== '' || ['marginl', 'marginr', 'marginv'].some((m) => col(m) !== '' && Number(col(m)) !== 0)) lossy = true;
    // A cue that was only a drawing has no text left and is skipped.
    if (plain.drawing && plain.text === '') continue;
    cues.push({ id: 0, start, end, text: plain.text });
  }
  if (bad) notices.push(skippedLines(bad));
  cues.sort((a, b) => a.start - b.start);
  cues.forEach((c, i) => (c.id = i));
  return finish('ass', cues, notices, lossy);
}

/** Reads SRT, WebVTT or ASS/SSA text. The format is detected from the content. Throws SubtitleError with a plain message. */
export function parseSubtitles(text: string): SubtitleDoc {
  if (text.length > MAX_INPUT) throw new SubtitleError('This file is too large for this page (limit 5 MB).');
  if (text.trim() === '') throw new SubtitleError('There is nothing to convert yet.');
  const format = detectFormat(text);
  if (!format) throw new SubtitleError(NOT_SUBTITLES);
  const lines = splitLines(text);
  const doc = format === 'ass' ? parseAss(lines) : parseBlocks(lines, format);
  if (doc.cues.length === 0) throw new SubtitleError('No subtitles were found in this text.');
  return doc;
}
