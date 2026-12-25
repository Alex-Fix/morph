// What a click needs from the settings (where Morph opens, where a screenshot goes), kept where a worker that just woke
// can read it without losing the click. `sidePanel.open` works only in the event's own turn or inside the callback of ONE
// extension API call made in that turn: not after a promise, not after IndexedDB. The badge colour of the toolbar button
// is such a value: the browser keeps it while the worker sleeps, and it is never visible, because no badge text is set.
// IndexedDB stays the source of the settings; this is a copy, written whenever they are applied (background/index.ts).
import { CAPTURE_TOOLS, type OpenIn, type Settings } from "./settings.ts";

export type SettingsHint = Pick<Settings, "openIn" | "captureTool">;
export type HintColor = [number, number, number, number];

const PLACES: readonly OpenIn[] = ["panel", "tab", "app"];
/** Tells our value from the browser's default colour. */
const MARK = 77;

export function encodeHint(settings: SettingsHint): HintColor {
  return [PLACES.indexOf(settings.openIn), CAPTURE_TOOLS.indexOf(settings.captureTool), MARK, 255];
}

/** undefined for any colour that encodeHint does not make (nothing was written yet). */
export function decodeHint(color: unknown): SettingsHint | undefined {
  if (!Array.isArray(color) || color.length !== 4 || color[2] !== MARK || color[3] !== 255) return undefined;
  const openIn = PLACES[Number(color[0])];
  const captureTool = CAPTURE_TOOLS[Number(color[1])];
  return openIn === undefined || captureTool === undefined ? undefined : { openIn, captureTool };
}
