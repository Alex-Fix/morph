import type { Connection } from '../../core/offline/offline';
import { ALL_FONT_FILES } from './pdf-fonts';

let working = false;

/**
 * Lets the service worker save all the PDF fonts (2.4 MB on the way), so that bold text or another font also works offline later on.
 * Call it after a PDF was made: a PDF itself loads only the styles it uses. Waits for a service worker to be in charge; does nothing
 * without one, or when the person asked the browser to save data. A failed download is silent and is tried again after the next PDF.
 */
export async function saveFonts(folder: string, win: Window | null): Promise<void> {
  const sw = win?.navigator.serviceWorker;
  const saver = (win?.navigator as (Navigator & { connection?: Connection }) | undefined)?.connection?.saveData;
  if (working || !win || !sw || !('caches' in win) || saver) return;
  working = true;
  try {
    if (!sw.controller) await new Promise((ok) => sw.addEventListener('controllerchange', ok, { once: true }));
    for (const file of ALL_FONT_FILES) {
      if (await win.caches.match(folder + file, { ignoreVary: true })) continue;
      const r = await win.fetch(folder + file);
      await r.arrayBuffer();
      if (!r.ok) return;
    }
  } catch { /* offline or no room */ } finally {
    working = false;
  }
}
