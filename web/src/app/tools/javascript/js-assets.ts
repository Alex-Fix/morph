/**
 * The JavaScript engine (QuickJS-ng compiled to WebAssembly, from quickjs-emscripten) is copied to a folder named
 * after the quickjs-emscripten version (see angular.json) and cached by the service worker when first used. The
 * JavaScript glue is bundled into the worker. Nothing comes from a CDN.
 */
export const QUICKJS_VERSION = '0.32.0';
/** The QuickJS-ng release inside that build. */
export const QUICKJS_NG_VERSION = '0.12.1';
export const QUICKJS_BASE = `/quickjs/ng-${QUICKJS_VERSION}/`;
export const QUICKJS_WASM = `${QUICKJS_BASE}emscripten-module.wasm`;
/** Size of the wasm file of the pinned version (checked by a spec); the page shows it before the first run. */
export const QUICKJS_WASM_BYTES = 528_551;
