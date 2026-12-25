# Background remover

Date: 2026-12-21 · Status: implemented (issue #174)

## What it does

`/bgremove` (group Edit) removes the background of a PNG, JPEG or WebP picture (file picker, drop, or paste; 25 MB at most) with a small segmentation model that runs on this device:

- preview on a checkerboard (the canvas sits on a CSS checkerboard, so transparency is visible);
- output background: transparent, a solid color (color input), or the original picture blurred (amount 1 to 10);
- edge sharpness (0 to 100 %, a smoothstep that narrows the soft edge of the upscaled mask) and soft edge / feather (0 to 10, a Gaussian-like blur of the mask, 1 % of the long side at 10);
- a restore / erase brush (pointer events: mouse, finger, pen; size slider; "Undo last stroke" one by one, stored as per-stroke diffs in `bg-history.ts`, and "Undo all brush strokes"; keyboard: with the brush on the picture is focusable, arrow keys move a visible cursor (Shift: bigger steps), Space or Enter starts and stops painting, Escape stops), kept as a signed edit plane at preview size that is scaled to the output size;
- "Show original" toggle; download PNG or WebP (alpha kept in both), copy as PNG to the clipboard (`ClipboardItem` with a promise, so the clipboard permission is requested inside the click).

The model sees a 320 x 320 version of the picture (stretched, as the model was trained). Preprocessing matches the reference U-2-Net / rembg code: each value is divided by the picture's largest value (1 for an all-black picture, so no division by zero), then (v - mean) / std; a dark picture is stretched the way the model saw its training data (`bg-tensor.ts`, unit-tested). Its 320 x 320 mask is scaled to the output size with bilinear interpolation (`bg-mask.ts`), then sharpened, edited with the brush and feathered, in this order. The output has the picture's own resolution (EXIF orientation applied by `createImageBitmap(..., { imageOrientation: 'from-image' })`), capped to 4096 px on the longest side (a note says when it was scaled down). The preview is composed at 1024 px so sliders stay fast; the download is composed once at full size from the same settings.

## Decision: model and licence

| | |
| --- | --- |
| Model | U-2-Net small ("u2netp"), the lightweight variant of U-2-Net (Qin et al., 2020), as an ONNX file |
| Source | `https://huggingface.co/BritishWerewolf/U-2-Netp` (a conversion of the `rembg` u2netp.onnx), file `onnx/model.onnx` |
| Pinned revision | `7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8` |
| Size | 4,574,861 bytes (4.4 MB) |
| sha256 | `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` |
| Licence | Apache-2.0 |

How the licence was checked (not from memory): the Hugging Face model card of the pinned repository has `license: apache-2.0` in its metadata and says "This model is licensed under the Apache License 2.0 to match the original U-2-Net model"; the original repository `xuebinqin/U-2-Net` ships the Apache License 2.0 text in its `LICENSE` file (read, and GitHub's licence API reports `Apache-2.0`). Apache-2.0 allows commercial use and redistribution (the licence text and attribution are kept in the docs and README). What could not be verified: the Hugging Face repository has no separate LICENSE file, and the training data (DUTS-TR) is research data whose terms are not a licence on the weights; the licence of the weights is the one the authors gave the repository.

Rejected, with reasons:

- RMBG-1.4 and RMBG-2.0: non-commercial licence.
- `@imgly/background-removal`: AGPL.
- IS-Net general use, `onnx-community/ISNet-ONNX`: that repository is tagged AGPL-3.0 on Hugging Face; other mirrors state Apache or MIT but their provenance is not clear, and the full model is 176 MB.
- BiRefNet-lite (`onnx-community/BiRefNet_lite-ONNX`, MIT): best quality, but the smallest file is 114 MB (fp16, which also does not run reliably on the WebAssembly CPU provider) and 224 MB in fp32. Too big for a "download on first use" tool today. It is the natural second choice if a "higher quality" download is ever added: the folder name with a revision prefix, the entry in `models.sha256` and a manifest entry are all that is needed.
- MODNet (`Xenova/modnet`, Apache-2.0, 6.6 MB quantized): portraits only, so a general tool would fail on objects and animals.
- u2net / silueta (43 to 176 MB): larger, same family, no licence advantage.

Quality trade-off: u2netp works on a 320 x 320 picture, so the mask is soft (hair, fur and thin structures are rough) and it picks one dominant subject. That is why the page has the sharpness slider and the brush, and says so. It is clearly weaker than BiRefNet or RMBG.

## Runtime

`onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 (MIT, checked in its `package.json`), added to `web/package.json` as an exact version. It was already installed as the dependency of `@huggingface/transformers` (speech); the tool reuses the same self-hosted files: `angular.json` copies `ort-wasm-simd-threaded.{mjs,wasm}` to `/ort/<version>/`, the `ort-wasm` service worker group caches them lazily, nginx serves `/ort/` immutable, and `scripts/check-ffmpeg-version.mjs` fails the build when `ORT_VERSION` in `tools/bgremove/bg-assets.ts` (or the speech copy) differs from the installed package.

The worker imports `onnxruntime-web/wasm` (CPU, WebAssembly SIMD), sets `wasmPaths` to our own `/ort/<version>/` files, `numThreads = 1` and `proxy = false`. The page is not cross-origin isolated, so there is no `SharedArrayBuffer`, no threads and no proxy worker. (Since #286 the pages are isolated; this tool stays on one thread.) The CSP is unchanged: `'wasm-unsafe-eval'` was already in `script-src`, `worker-src 'self' blob:` covers the worker, `connect-src 'self'` covers the model, and `'unsafe-eval'` is not needed (checked in Chrome against the generated CSP).

WebGPU is not used. The WebGPU runtime (`ort-wasm-simd-threaded.jsep.wasm`) is 28 MB more to host and cache, while u2netp at 320 x 320 takes about a second on the CPU build. If a larger model is added later, that is the time to add a WebGPU path (with a fallback to wasm) and the "device lost" message.

## Self-hosting the model

Like the speech models and not part of the build: `deploy/fetch-models.sh` has the repository and pinned revision for folder `u2netp-7112208`, `deploy/models.sha256` lists `u2netp-7112208/onnx/model.onnx` with its sha256, the `data` stage of `web/Dockerfile` already runs the script, and nginx serves `/models/` (no gzip, immutable). The folder name ends with the first 7 characters of the revision. A spec (`bg-model.spec.ts`) checks that `bg-model.ts` agrees with `models.sha256` and `fetch-models.sh`; the speech spec now ignores the non-`whisper-` lines. The browser never talks to Hugging Face.

In the browser (`bg-model.service.ts`, `bg-download.ts`): nothing is downloaded until the tool is open and the visitor chooses a picture or presses "Download the model (4.4 MB)". Progress is shown, the download can be cancelled, a download with no data for 30 s fails as interrupted, the length and the sha256 are checked before use, and the file is saved in the Cache API (`morph-bgremove-model-v1`, own cache like the speech models; "Remove all offline data" on `/offline` deletes it, and the tool has "Remove the saved model"). Errors with a clear text and a "Try again" button: not installed on this server (404 or the app's own page served in place), interrupted, damaged file, not enough storage, no WebAssembly, out of memory, model failed.

## Accessibility, errors and races

- One live region (`role=status`, `aria-live=polite`) is always in the page; it says the stage ("Removing the background...") and notices. Download progress is announced in quarters (0, 25, 50, 75, 100 %), not on every percent. Errors use `role=alert`.
- The canvas has a text label and `aria-describedby` instructions for the keyboard brush.
- Messages have a line of their own with reserved room (brush messages under the picture, saving and copying by the download buttons), and the undo buttons stay in place, switched off with `aria-disabled`, once the brush was used. So nothing moves while painting and the focus is not lost after the last undo. The download buttons do the same while a file is written. When a focused Cancel, Try again or model button goes away, the focus moves to the button that replaces it or to the file picker.
- One Space-to-Space (or pointer) stroke is one undo step: a held key does not start and stop again, a second finger is ignored, and a pointer stroke first ends a keyboard one. A keyboard stroke that changed nothing says so.
- Small pictures are drawn up to 4 times bigger on screen (`viewZoom`), so they can be painted on; the file keeps its size.
- While the file is being written ("Preparing the file...") the file input is disabled and drops and pastes are ignored, so the picture cannot be replaced under `render()`.
- A new file that is rejected (type or size) while a picture is being processed stops that run (model download and worker), clears its status and Cancel button, and drops a picture that never got its mask; a finished picture is kept next to the error.
- A decode that fails with `RangeError` / `NotReadableError` / an allocation message shows the out-of-memory text, not "could not be read". `pixelsAt` refuses a closed bitmap.
- On any failure the worker releases the ONNX session before forgetting it (`bg-engine-holder.ts`, tested with a fake engine).
- The model service deletes other files in the model cache (an older model) when it looks at the cache; the cache name is unchanged.

## Privacy and stats

Nothing is uploaded. Pixels go to the worker only. Stats are content-free: tool `bgremove`, converter `bgremove`, input extension (png, jpg, webp), output extension `png`, size in bytes, status (error type on failure). File names are used locally for the download name only.

## Files (`src/app/tools/bgremove/`)

Pure (no Angular, no DOM): `bg-model.ts` (manifest, failures, sha256), `bg-image.ts` (limits, type check, size cap, names), `bg-tensor.ts` (picture to tensor, probabilities to mask), `bg-history.ts` (per-stroke undo), `bg-engine-holder.ts` (engine kept by the worker, released on failure), `bg-mask.ts` (bilinear resize, sharpen, feather, brush, mask pipeline), `bg-compose.ts` (transparent, color and blurred-background compositing), `bg-download.ts` (progress, stall and length checks around `fetch`). Engine and worker: `bg-engine.ts` (takes the loaded `onnxruntime-web` module, so tests can pass the Node build), `bg-job.ts`, `bgremove.worker.ts`, `bgremove-runner.ts`, `bg-assets.ts`. UI: `bgremove-page.*`, `bg-model.service.ts`, `bg-canvas.ts` (decode, canvases).

Tests: all the maths and the manifest agreement run in Vitest. `bg-engine.spec.ts` runs the real `onnxruntime-web` (Node build) on a tiny ONNX model written by hand in the spec (ReduceMean over the channels), so the engine, tensor layout and mask normalisation are exercised without the 4.4 MB file in the repository. The real model was also run once in Chrome (headless, the production build behind the generated CSP) on photographs and illustrations.

## Limits

| Limit | Value |
| --- | --- |
| Input file | 25 MB, PNG, JPEG or WebP |
| Output size | 4096 px on the longest side |
| Preview | 1024 px on the longest side |
| Model input | 320 x 320 |
| Threads | 1 (measured without cross-origin isolation; since #286 the pages are isolated, but this tool still uses one thread) |
