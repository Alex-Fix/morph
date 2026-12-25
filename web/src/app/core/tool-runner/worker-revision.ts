/**
 * Every worker script imports this, so that all their file names (which carry a hash of the content) change together when `REVISION` does.
 *
 * Morph's pages are cross-origin isolated, and such a page may only start a worker whose own script was sent with
 * `Cross-Origin-Embedder-Policy`. Browsers keep the hashed scripts for a year with the headers they once came with, also in the
 * service worker, so a script under an old name would not start. Raise the number whenever a new header must reach the workers. The worker
 * scripts that do not come from here have it in their address: `/ort/…/threads/`, `/ffmpeg/…/worker-2/`, `/ocr/…/worker-2/` and `/csharp/<hash>/`.
 */
const REVISION = 2;
performance.mark(`worker-revision-${REVISION}`);
