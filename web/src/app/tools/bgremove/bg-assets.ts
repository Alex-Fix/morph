/**
 * The engine's WebAssembly runtime (onnxruntime-web) is the same single-thread SIMD build the speech tool uses. It is copied to a folder
 * named after the package version (see angular.json) and cached by the service worker when first used. Nothing is loaded from another site.
 * scripts/check-ffmpeg-version.mjs fails the build when this version and the installed package differ.
 */
export const ORT_VERSION = '1.31.0-dev.20260914-8d85527a0';
export const ORT_FOLDER = `/ort/${ORT_VERSION}/`;
export const ORT_MJS_URL = `${ORT_FOLDER}ort-wasm-simd-threaded.mjs`;
export const ORT_WASM_URL = `${ORT_FOLDER}ort-wasm-simd-threaded.wasm`;
