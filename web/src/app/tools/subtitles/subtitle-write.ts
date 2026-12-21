import { ASS_DEFAULT_STYLE, Cue, SubFormat, formatAssClock, formatClock } from './subtitle-types';

export type LineEnding = 'lf' | 'crlf';

export interface WriteOptions { eol?: LineEnding }

const STYLE_TAGS = /<(\/?)([ibus])>/gi;

/** Lines of the text with no blank line (a blank line would end the cue) and no stray carriage returns. */
const lines = (text: string): string[] => text.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim() !== '');

/** Keeps <i> <b> <u> <s> and (for SRT) <font>; removes every other tag. */
function keepTags(text: string, allowFont: boolean): string {
  return text.replace(/<\/?[A-Za-z][^<>\n]{0,200}>|<\d{1,2}:\d{2}[:.\d]{0,12}>|\{\\[^{}\n]{0,400}\}/g, (tag) => {
    const name = /^<\/?([A-Za-z]+)/.exec(tag)?.[1]?.toLowerCase();
    if (name && ['i', 'b', 'u', 's'].includes(name) && /^<\/?[A-Za-z]\s*>$/.test(tag)) return tag.toLowerCase();
    if (allowFont && name === 'font') return tag;
    return '';
  });
}

const ANY_TAG = /<\/?[A-Za-z][^<>\n]{0,200}>|<\d{1,2}:\d{2}[:.\d]{0,12}>|\{\\[^{}\n]{0,400}\}/g;
const VTT_KEEP = /^(?:<\/?[ibus]>|<\/[vc]>|<v(?:\.[^\s<>]+)*[ \t][^<>]+>|<c(?:\.[^\s<>]+)*>)$/i;
const ENTITY_AMP = /&(?!(?:amp|lt|gt|nbsp|lrm|rlm|#\d{1,7}|#x[0-9a-fA-F]{1,6});)/g;

/**
 * Cue text for WebVTT: the tags i b u s, voice (<v Name>) and class (<c.x>) stay as tags; every other tag is removed;
 * in the rest of the text & and < become &amp; and &lt; (an existing entity such as &amp; is left alone).
 */
export function vttText(text: string): string {
  const esc = (s: string) => s.replace(ENTITY_AMP, '&amp;').replace(/</g, '&lt;');
  let out = '';
  let last = 0;
  for (const m of text.matchAll(ANY_TAG)) {
    out += esc(text.slice(last, m.index));
    if (VTT_KEEP.test(m[0])) out += /^<\/?[ibus]>$/i.test(m[0]) ? m[0].toLowerCase() : m[0];
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

/** Cue text to the ASS dialogue text: \N for line breaks, {\i1} for <i>, no other markup. */
export function plainToAss(text: string): string {
  const body = lines(keepTags(text, false)).join('\\N').replace(/\{/g, '(').replace(/\}/g, ')');
  return body.replace(STYLE_TAGS, (_m, close: string, k: string) => `{\\${k.toLowerCase()}${close ? 0 : 1}}`);
}

const ASS_HEADER = [
  '[Script Info]',
  'Title: Subtitles',
  'ScriptType: v4.00+',
  'WrapStyle: 0',
  'ScaledBorderAndShadow: yes',
  'PlayResX: 1920',
  'PlayResY: 1080',
  '',
  '[V4+ Styles]',
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
  ASS_DEFAULT_STYLE,
  '',
  '[Events]',
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
];

/** Writes cues as SRT, WebVTT or ASS text. Cues with no text are written as they are; remove them first if they are not wanted. */
export function writeSubtitles(cues: readonly Cue[], format: SubFormat, opts: WriteOptions = {}): string {
  const nl = opts.eol === 'crlf' ? '\r\n' : '\n';
  const end = (c: Cue) => Math.max(c.start, c.end);
  const out: string[] = [];
  if (format === 'srt') {
    cues.forEach((c, i) => {
      out.push(`${i + 1}`, `${formatClock(c.start, ',')} --> ${formatClock(end(c), ',')}`, ...lines(keepTags(c.text, true)), '');
    });
  } else if (format === 'vtt') {
    out.push('WEBVTT', '');
    for (const c of cues) {
      out.push(`${formatClock(c.start, '.')} --> ${formatClock(end(c), '.')}`, ...lines(vttText(c.text).replace(/-->/g, '->')), '');
    }
  } else {
    out.push(...ASS_HEADER);
    for (const c of cues) out.push(`Dialogue: 0,${formatAssClock(c.start)},${formatAssClock(end(c))},Default,,0,0,0,,${plainToAss(c.text)}`);
    out.push('');
  }
  return out.join(nl);
}

const KNOWN_EXT = /\.(srt|vtt|ass|ssa|txt)$/i;

/**
 * The download name: the input name with its subtitle extension replaced, so a language suffix stays
 * ("Movie.en.srt" gives "Movie.en.vtt"). Without a name it is "subtitles.<ext>". Path parts and control characters are removed.
 */
export function outputName(inputName: string | null | undefined, format: SubFormat): string {
  // eslint-disable-next-line no-control-regex
  const clean = (inputName ?? '').replace(/[\\/\u0000-\u001f<>:"|?*]/g, '_').trim().replace(KNOWN_EXT, '').replace(/^\.+/, '').slice(0, 100);
  return `${clean || 'subtitles'}.${format}`;
}
