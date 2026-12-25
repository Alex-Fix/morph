// The browser side of a capture: the screenshot call and the encoding. Kept out of handlers.ts so that file has no
// browser globals. Runs in the service worker (OffscreenCanvas and createImageBitmap exist there; no offscreen document
// and no extra permission). Not unit-tested here: handlers.test.ts passes fakes, and the real thing is in the Chrome check.
import { cropBox, type CaptureFormat, type Region } from "../capture.ts";

const JPEG_QUALITY = 0.92;

/**
 * The visible area of a window's active tab as a PNG, once. Needs activeTab. The size is checked later, not here. `then`
 * runs in the API's callback (not after its promise): only there may the caller still open the side panel.
 */
export function captureVisible(windowId: number | undefined, then: (shot: Promise<Uint8Array>) => void): void {
  chrome.tabs.captureVisibleTab(
    windowId ?? chrome.windows.WINDOW_ID_CURRENT,
    { format: "png" },
    (dataUrl: string | undefined) => {
      const error = chrome.runtime.lastError?.message;
      then(decode(error === undefined ? dataUrl : undefined));
    },
  );
}

async function decode(dataUrl: string | undefined): Promise<Uint8Array> {
  if (dataUrl?.startsWith("data:image/") !== true) throw new Error("capture returned no image");
  // fetch of a data: URL decodes it without a size cap (decodeDataUrl would refuse above 25 MB, before the JPEG retry).
  return new Uint8Array(await (await fetch(dataUrl)).arrayBuffer());
}

/** Encodes the captured PNG in `format`, cut to the region when there is one. */
export async function render(
  image: Uint8Array,
  region: Region | undefined,
  format: CaptureFormat,
): Promise<Uint8Array | undefined> {
  if (region === undefined && format === "png") return image;
  const bitmap = await createImageBitmap(new Blob([image.slice().buffer]));
  try {
    const box =
      region === undefined
        ? { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height }
        : cropBox(region, bitmap.width, bitmap.height);
    if (box === undefined) return undefined;
    const canvas = new OffscreenCanvas(box.sw, box.sh);
    const context = canvas.getContext("2d");
    if (context === null) return undefined;
    context.drawImage(bitmap, box.sx, box.sy, box.sw, box.sh, 0, 0, box.sw, box.sh);
    const blob = await canvas.convertToBlob({ type: `image/${format}`, quality: JPEG_QUALITY });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}
