/**
 * The speech engine's WebAssembly runtime (onnxruntime-web) is copied to a folder named after the package version (see
 * angular.json) and cached by the service worker when first used, like jq and ffmpeg. The models live in /models/ (core/speech).
 * Nothing is ever loaded from another site.
 */
export const ORT_VERSION = '1.31.0-dev.20260914-8d85527a0';
export const ORT_FOLDER = `/ort/${ORT_VERSION}/`;
export const ORT_MJS_URL = `${ORT_FOLDER}ort-wasm-simd-threaded.mjs`;
/** The same script at its own address, for work with several threads: it starts itself as a worker for each (see core/tool-runner/worker-revision.ts). */
export const ORT_THREADS_MJS_URL = `${ORT_FOLDER}threads/ort-wasm-simd-threaded.mjs`;
export const ORT_WASM_URL = `${ORT_FOLDER}ort-wasm-simd-threaded.wasm`;
/** Size of the .wasm file, for the progress of the first download in the Notes tab. `npm run check:assets` compares it with the package. */
export const ORT_WASM_BYTES = 14264838;
