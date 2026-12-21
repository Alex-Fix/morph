import { uniqueNames } from '../../core/files/zip';

// Control characters, C1 controls, zero-width and bidi override/isolate characters, BOM, interlinear annotation marks,
// tag characters, and the invisible fillers (combining grapheme joiner, Hangul fillers).
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb\u{E0000}-\u{E007F}]/gu;
/** Longest cleaned path in UTF-8 bytes. Well below the ZIP name limit (65535), so a written archive is never corrupt. */
export const MAX_PATH_BYTES = 240;
const MAX_SEGMENT_BYTES = 200;
const utf8 = new TextEncoder();
const byteLen = (s: string): number => utf8.encode(s).length;

/** Cuts `s` to at most `max` UTF-8 bytes (whole characters), keeping a short extension when there is one. */
function limitBytes(s: string, max: number): string {
  if (byteLen(s) <= max) return s;
  const dot = s.lastIndexOf('.');
  const ext = dot > 0 && byteLen(s.slice(dot)) <= 12 ? s.slice(dot) : '';
  let out = '';
  let used = byteLen(ext);
  for (const ch of s.slice(0, ext ? dot : s.length)) {
    const n = byteLen(ch);
    if (used + n > max) break;
    out += ch;
    used += n;
  }
  return (out.replace(/[. ]+$/, '') || '_') + ext;
}
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;

export interface CleanPath { path: string; cleaned: boolean; /** Set when the name had nothing left (for example the root "./"). */ empty?: true }

function cleanSegment(seg: string): string {
  let s = seg.replace(/[:*?"<>|]/g, '_').replace(/[. ]+$/, '');
  s = limitBytes(s, MAX_SEGMENT_BYTES);
  if (RESERVED.test(s)) s = `_${s}`;
  return s;
}

/**
 * Turns a name read from an archive into a safe relative path. Names are only shown and used for downloads (nothing is
 * written to disk by us), but they must not be able to mislead: no "..", no absolute or drive paths, no backslash
 * tricks, no hidden or direction-changing characters. `cleaned` says whether anything had to change.
 */
export function cleanPath(raw: string): CleanPath {
  let cleaned = false;
  let s = raw;
  const visible = s.replace(HIDDEN, '_');
  if (visible !== s) { s = visible; cleaned = true; }
  if (s.includes('\\')) { s = s.replace(/\\/g, '/'); cleaned = true; }
  if (/^([a-zA-Z]:)?\/+/.test(s)) { s = s.replace(/^([a-zA-Z]:)?\/+/, ''); cleaned = true; }
  const out: string[] = [];
  for (const seg of s.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { cleaned = true; continue; }
    const c = cleanSegment(seg);
    if (c !== seg) cleaned = true;
    if (c) out.push(c);
  }
  if (out.length === 0) return { path: 'file', cleaned: true, empty: true };
  // Too long overall: drop folders from the front (the file name matters most; each part is at most 200 bytes already).
  while (out.length > 1 && byteLen(out.join('/')) > MAX_PATH_BYTES) { out.shift(); cleaned = true; }
  return { path: out.join('/'), cleaned };
}

/** Makes paths unique (case-insensitive, and equal after Unicode NFC normalisation), adding " (2)" before the extension of the last part. */
export function uniquePaths(paths: readonly string[]): string[] {
  const used = new Set<string>();
  return paths.map((p) => {
    const slash = p.lastIndexOf('/');
    const dir = p.slice(0, slash + 1);
    const base = p.slice(slash + 1);
    const dot = base.lastIndexOf('.');
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : '';
    let name = p;
    const key = (x: string) => x.normalize('NFC').toLowerCase();
    for (let n = 2; used.has(key(name)); n++) name = `${dir}${stem} (${n})${ext}`;
    used.add(key(name));
    return name;
  });
}

/** The name a single downloaded file gets: only the last part of the path, made safe. */
export function downloadName(path: string): string {
  const last = path.slice(path.lastIndexOf('/') + 1);
  // uniqueNames strips leading dots; one leading dot (".gitignore") is harmless and part of the name, so it is kept.
  if (/^\.[^.]/.test(last)) return `.${uniqueNames([last.slice(1)])[0]}`;
  return uniqueNames([last])[0];
}
