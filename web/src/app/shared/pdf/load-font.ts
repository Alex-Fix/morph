import { ToolError } from '../../core/tool-runner/tool-runner';

const loaded = new Map<string, Promise<Uint8Array>>();

async function fetchFont(url: string): Promise<Uint8Array> {
  let bytes: Uint8Array | null = null;
  try {
    const r = await fetch(url);
    if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
  } catch { /* offline */ }
  // A TrueType file starts with 00 01 00 00; anything else is an error page.
  if (!bytes || bytes.length < 1000 || bytes[0] !== 0 || bytes[1] !== 1) throw new ToolError('The fonts for the PDF could not be loaded. Connect to the internet once; they are saved for next time.', 'assets');
  return bytes;
}

/** A font file from our own origin, kept for the next PDF. Fails with a `ToolError` of kind `assets`; the next call tries again. */
export function loadFont(url: string): Promise<Uint8Array> {
  let font = loaded.get(url);
  if (!font) {
    loaded.set(url, (font = fetchFont(url)));
    font.catch(() => loaded.delete(url));
  }
  return font;
}
