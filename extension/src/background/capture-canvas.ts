// The browser side of a capture: the screenshot call and the crop. Kept out of handlers.ts so that file has no browser
// globals. Runs in the service worker (OffscreenCanvas and createImageBitmap exist there; no offscreen document and no
// extra permission). Not unit-tested here: handlers.test.ts passes fakes, and the real thing is in the Chrome check.
import { cropBox, type CaptureFormat, type Region } from "../capture.ts";
import { decodeDataUrl } from "../payload.ts";

const JPEG_QUALITY = 0.92;

/** The visible area of a window's active tab. Needs activeTab (granted by the click, the shortcut or the popup). */
export async function captureVisible(windowId: number | undefined, format: CaptureFormat): Promise<Uint8Array> {
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId ?? chrome.windows.WINDOW_ID_CURRENT, {
    format,
    quality: JPEG_QUALITY * 100,
  });
  const bytes = decodeDataUrl(dataUrl);
  if (bytes === undefined || bytes === "too_large") throw new Error("capture returned no image");
  return bytes;
}

/** Cuts the region out of a captured image. */
export async function crop(image: Uint8Array, region: Region, format: CaptureFormat): Promise<Uint8Array | undefined> {
  const bitmap = await createImageBitmap(new Blob([image.slice().buffer]));
  try {
    const box = cropBox(region, bitmap.width, bitmap.height);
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
