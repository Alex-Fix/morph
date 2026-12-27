import { Target, rowName } from '../extension/tool-map';
import { fileActions } from '../files/file-actions';
import type { Translate } from '../search/search';
import { TOOLS } from '../tools/tool-registry';
import type { PaletteItem } from './palette-items';

/** What can be done with files that were dropped, pasted or chosen here, best first. The same actions as on /open. */
export function fileItems(t: Translate, files: readonly { name: string; type: string; size?: number }[]): PaletteItem[] {
  return fileActions(files).map((a) => {
    const tool = TOOLS.find((x) => x.id === a.tool)!;
    const label = t(a.label), name = t(tool.name);
    return { id: `file:${a.id}`, kind: a.job ? 'Job' : 'Tool', group: 'What do you want to do with it?', label, hint: label === name ? '' : name, glyph: a.glyph ?? tool.glyph, color: tool.color, keywords: '', take: a };
  });
}

/** The tools for pasted text, in the order given. */
export function textItems(t: Translate, targets: readonly Target[]): PaletteItem[] {
  return targets.map((x) => {
    const tool = TOOLS.find((y) => y.id === x.tool)!;
    return { id: `text:${x.tool}`, kind: 'Tool', group: 'Open it in', label: t(rowName(x)), hint: t(tool.group), glyph: tool.glyph, color: tool.color, keywords: '', take: { ...x, text: true } };
  });
}
