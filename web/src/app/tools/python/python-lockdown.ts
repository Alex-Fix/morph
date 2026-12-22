/**
 * The Pyodide-specific part of the lockdown. The worker's own scope is stripped by `lockdownScope`
 * (core/sandbox/scope-lockdown.ts); see docs/design/2026-12-21-python-sandbox.md for the three layers.
 */

type Scope = Record<string, unknown>;

/**
 * The object the Python `js` module is built on, instead of the worker's global scope. It has what the standard
 * library and the event loop need and nothing that can open a connection. Frozen so the code cannot add to it.
 */
export function safeGlobals(scope: Scope): object {
  const pick = ['Math', 'Date', 'JSON', 'Number', 'String', 'Array', 'BigInt', 'Intl', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'performance'];
  const out: Scope = {};
  for (const k of pick) if (scope[k] !== undefined) out[k] = scope[k];
  return Object.freeze(out);
}

/** The API calls that would install packages; they are replaced with a function that says no. */
export function blockPackageLoading(api: object): void {
  for (const key of ['loadPackage', 'loadPackagesFromImports']) {
    const no = () => {
      throw new Error('Packages are not available in this sandbox');
    };
    try {
      // Configurable: the runtime's own fatal-error handler redefines these properties, and must not fail while doing it.
      Object.defineProperty(api, key, { value: no, configurable: true, writable: true, enumerable: false });
    } catch {
      /* the api object is frozen: nothing more to do */
    }
  }
}
