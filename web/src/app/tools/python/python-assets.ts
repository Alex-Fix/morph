/**
 * The Python runtime (Pyodide: CPython on WebAssembly) is copied to a folder named after the package version (see
 * angular.json) and cached by the service worker when first used. Only the core is served: no package index, no CDN.
 */
export const PYODIDE_VERSION = '314.0.8';
export const PYODIDE_BASE = `/pyodide/${PYODIDE_VERSION}/`;
/** The files the runtime fetches at start, with their size for the progress bar (sizes of the pinned version, checked by a spec). */
export const PYODIDE_FILES: readonly { name: string; size: number }[] = [
  { name: 'pyodide.asm.wasm', size: 9_597_892 },
  { name: 'python_stdlib.zip', size: 2_545_550 },
  { name: 'pyodide.asm.mjs', size: 1_250_259 },
  { name: 'pyodide-lock.json', size: 119_077 },
  { name: 'pyodide.mjs', size: 17_758 },
];
export const PYODIDE_TOTAL_BYTES = PYODIDE_FILES.reduce((n, f) => n + f.size, 0);
