import { matchTools } from '../files/file-match';
import { TOOLS } from '../tools/tool-registry';
import { type DetectKind, detect } from '../detect/detect';
import type { Arrival } from './extension-protocol';

/** A tool in Morph, and the setting the receiving page applies (`mode`, see Handoff). */
export interface Target { tool: string; mode?: string | undefined }

/** Tools that take a piece of text, best known first. Shared with the "Open with" page. */
export const TEXT_TARGETS: readonly Target[] = [
  { tool: 'json' }, { tool: 'yaml' }, { tool: 'data' }, { tool: 'query' }, { tool: 'format' }, { tool: 'types' }, { tool: 'encode' }, { tool: 'hash', mode: 'hash' }, { tool: 'qr' }, { tool: 'text', mode: 'count' },
];

/** Tool ids the extension may name (`tool` in the fragment or the response), as Morph tools. Registry ids work as well when the tool takes the content. */
const TEXT_ALIASES: Record<string, Target> = {
  json: { tool: 'json' },
  hash: { tool: 'hash', mode: 'hash' },
  base64: { tool: 'hash', mode: 'base64-decode' },
  jwt: { tool: 'hash', mode: 'jwt' },
  url: { tool: 'encode' },
  diff: { tool: 'format' },
  units: { tool: 'utils', mode: 'units' },
  urldecode: { tool: 'encode', mode: 'url-decode' },
  timestamp: { tool: 'time', mode: 'time' },
  cron: { tool: 'time', mode: 'cron' },
  color: { tool: 'color' },
  regex: { tool: 'text', mode: 'regex' },
};
const IMAGE_ALIASES: Record<string, Target> = {
  image: { tool: 'image' },
  photo: { tool: 'photo' },
  bgremove: { tool: 'bgremove' },
  ocr: { tool: 'photo', mode: 'ocr' },
};

const ready = (id: string) => TOOLS.some((t) => t.id === id && t.ready);

/** The tool for what arrived, or null when the name is unknown or the tool cannot take this content (then the picker is shown). */
export function resolveTool(a: Pick<Arrival, 'kind'> & { mime?: string; name?: string }, id: string | undefined): Target | null {
  if (!id) return null;
  if (a.kind === 'text') {
    const t = TEXT_ALIASES[id] ?? TEXT_TARGETS.find((x) => x.tool === id);
    return t && ready(t.tool) ? t : null;
  }
  const t = IMAGE_ALIASES[id] ?? { tool: id };
  const ok = matchTools({ name: a.name ?? 'image', type: a.mime ?? '' }).some((m) => m.tool === t.tool && !m.text);
  return ok ? t : null;
}

/** The name that stands for this tool and setting in a text hand-over: `resolveTool` the other way round, for the extension's popup. */
export function textToolName(t: Target): string {
  return Object.entries(TEXT_ALIASES).find(([, a]) => a.tool === t.tool && a.mode === t.mode)?.[0] ?? t.tool;
}

/** The tool (and setting) that suits each kind of text best. */
export const SUGGESTED: Readonly<Record<DetectKind, Target>> = {
  json: { tool: 'json' },
  jwt: { tool: 'hash', mode: 'jwt' },
  base64: { tool: 'hash', mode: 'base64-decode' },
  urlencoded: { tool: 'encode', mode: 'url-decode' },
  timestamp: { tool: 'time', mode: 'time' },
  color: { tool: 'color' },
  cron: { tool: 'time', mode: 'cron' },
  regex: { tool: 'text', mode: 'regex' },
  csv: { tool: 'data' },
  xml: { tool: 'data' },
  units: { tool: 'utils', mode: 'units' },
};

export interface PickerRow extends Target { hint?: DetectKind }

/** English name for a row (the tool's name, except for the OCR entry of the image toolkit). */
export function rowName(r: Target): string {
  return r.tool === 'photo' && r.mode === 'ocr' ? 'Image to text (OCR)' : (TOOLS.find((t) => t.id === r.tool)?.name ?? r.tool);
}

/** Tools that accept this content, the best guess first, never the one it is already in. */
export function pickerRows(a: { kind: 'text'; text: string } | { kind: 'image'; mime: string; name: string }, except?: Target): PickerRow[] {
  let rows: PickerRow[];
  if (a.kind === 'text') {
    rows = TEXT_TARGETS.filter((t) => ready(t.tool)).map((t) => ({ ...t }));
    const hint = detect(a.text);
    const s = hint ? SUGGESTED[hint] : null;
    if (hint && s && ready(s.tool)) {
      // The suggested tool goes first and is not listed twice; a Base64/JWT suggestion replaces the plain Hash row.
      rows = rows.filter((r) => !(r.tool === s.tool && (r.mode === s.mode || s.tool === 'hash')));
      rows.unshift({ ...s, hint });
    }
  } else {
    rows = matchTools({ name: a.name, type: a.mime }).filter((m) => !m.text).map((m) => ({ tool: m.tool }));
    const photo = rows.findIndex((r) => r.tool === 'photo');
    if (photo >= 0) rows.splice(photo + 1, 0, { tool: 'photo', mode: 'ocr' });
  }
  return rows.filter((r) => !except || r.tool !== except.tool || r.mode !== except.mode);
}
