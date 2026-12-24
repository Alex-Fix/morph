/** A function that uses one SIMD instruction. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
/** A function that catches with try_table (exnref), the final form of exception handling. The older form is not enough for .NET 11. */
const EXCEPTIONS = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 16, 1, 14, 0, 2, 105, 31, 64, 1, 3, 0, 0, 11, 0, 11, 26, 11]);

/**
 * Whether this browser runs WebAssembly with what .NET needs: SIMD, and exception handling (in Safari: 18.4 and later).
 * Without either .NET's start neither succeeds nor fails, it never ends. Both are the modules .NET itself tests with.
 */
export function hasWasmSimd(): boolean {
  return typeof WebAssembly === 'object' && WebAssembly.validate(SIMD) && WebAssembly.validate(EXCEPTIONS);
}
