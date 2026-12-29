import type { DetectKind } from '../detect/detect';
import { type Target, pickerRows } from '../extension/tool-map';
import { MAX_HANDOFF } from '../handoff/limits';
import { MAX_QUERY } from '../search/match';

/** What pasted text is called: what it looks like, a web address, or null for plain text. */
export type PastedKind = DetectKind | 'link' | null;

/** What Ctrl+K does with pasted text: put it in the box as usual, say that it is too long, or keep it and offer the tools for it. */
export type Pasted = { do: 'type' } | { do: 'too-long' } | { do: 'hold'; /** To hand over: a link without the spaces around it. */ text: string; kind: PastedKind; targets: readonly Target[] };

const TYPE: Pasted = { do: 'type' };
/** Far more than a QR code or a browser takes. Longer text is judged like any other. */
const MAX_LINK = 8000;

/** One http(s) address and nothing else. It is only looked at, never opened. Not a kind of `detect()`: those are part of the extension's protocol. */
export function isLink(text: string): boolean {
  if (text.length > MAX_LINK || !/^https?:\/\/[^\s<>"]+$/i.test(text)) return false;
  try { return new URL(text).hostname !== ''; } catch { return false; }
}

/** The text beside copied files is only their names: some systems put those on the clipboard too, and then the files are what was copied. */
export function onlyNames(text: string, files: readonly { name: string }[]): boolean {
  if (!files.length || text.length > 300 * files.length) return false;
  const same = (s: string) => s.normalize('NFC').trim();
  const names = new Set(files.map((f) => same(f.name)));
  return text.split(/[\r\n]+/).filter((l) => l.trim()).every((l) => names.has(same(l)));
}

/** Pure: looks at the text (see `detect` for how much of it) and gives nothing of it back. */
export function readPasted(text: string): Pasted {
  if (text.length > MAX_HANDOFF) return { do: 'too-long' };
  const t = text.trim();
  if (!t) return TYPE;
  if (isLink(t)) return { do: 'hold', text: t, kind: 'link', targets: [{ tool: 'qr' }, { tool: 'encode', mode: /%[0-9a-f]{2}/i.test(t) ? 'url-decode' : undefined }] };
  const rows = pickerRows({ kind: 'text', text });
  const kind = rows[0]?.hint ?? null;
  // An amount such as "10 km" is something to search for.
  if (kind === 'units' || (kind === null && t.length <= MAX_QUERY && !/[\r\n]/.test(t))) return TYPE;
  // The tool that fits goes first, and stands there once.
  return { do: 'hold', text, kind, targets: rows.filter((r, i) => i === 0 || r.tool !== rows[0]!.tool).map((r) => ({ tool: r.tool, mode: r.mode })) };
}
