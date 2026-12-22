/**
 * The JavaScript engine (QuickJS-ng compiled to WebAssembly, from quickjs-wasi) is copied to a folder named after the
 * package and its version (see angular.json) and cached by the service worker when first used. The JavaScript glue is
 * bundled into the worker. Nothing comes from a CDN.
 */
export const QUICKJS_VERSION = '3.10.0';
/** The QuickJS-ng release inside that build. */
export const QUICKJS_NG_VERSION = '0.18.0';
export const QUICKJS_BASE = `/quickjs/quickjs-wasi-${QUICKJS_VERSION}/`;
/** The engine, and the package's extensions for TextEncoder and TextDecoder and for structuredClone. */
export const QUICKJS_FILES = { engine: `${QUICKJS_BASE}quickjs.wasm`, encoding: `${QUICKJS_BASE}encoding.so`, structuredClone: `${QUICKJS_BASE}structured-clone.so` } as const;
/** Size of the three files of the pinned version (checked by a spec); the page shows it before the first run. */
export const QUICKJS_BYTES = 654_755;
