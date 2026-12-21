/** The SQLite engine (WebAssembly) is copied to a folder named after the package version (see angular.json) and cached by the service worker when first used. */
export const SQLITE_VERSION = '3.55.0-build1';
export const SQLITE_WASM_URL = `/sqlite/${SQLITE_VERSION}/sqlite3.wasm`;
