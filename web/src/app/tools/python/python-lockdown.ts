/**
 * Takes the network and storage away from the worker, after the runtime has loaded its files. This is one of three
 * layers (see docs/design/2026-12-21-python-sandbox.md): the Python `js` module only sees the small object from
 * `safeGlobals`, this function removes `fetch` and its relatives from the worker itself, and the page's
 * Content-Security-Policy (connect-src 'self', no eval) is the backstop the browser enforces.
 */

/** Things on the worker's global scope that can reach the network, start other code, or read this site's stored data. */
export const REMOVED_GLOBALS = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebTransport',
  'EventSource',
  'importScripts',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'RTCPeerConnection',
  'indexedDB',
  'caches',
] as const;

/** Things on `navigator` of the worker (the file system access, sending beacons, and so on). */
export const REMOVED_NAVIGATOR = ['sendBeacon', 'storage', 'locks', 'serviceWorker', 'connection', 'mediaDevices', 'usb', 'hid', 'serial', 'bluetooth'] as const;

type Scope = Record<string, unknown>;

/** Makes a property unusable on the object itself: deleted, or when it cannot be deleted, shadowed with undefined. Returns true when it is gone or blocked. */
function remove(target: object, key: string): boolean {
  try {
    if (!(key in target)) return true;
  } catch {
    return true;
  }
  try {
    if (Reflect.deleteProperty(target, key) && !(key in target)) return true;
  } catch {
    /* fall through */
  }
  try {
    // Shadow what the prototype offers with undefined, so `typeof fetch` is 'undefined' and a call fails at once.
    Object.defineProperty(target, key, { value: undefined, configurable: false, writable: false });
    return (target as Record<string, unknown>)[key] === undefined;
  } catch {
    return false;
  }
}

/** Deletes `key` from every level of the prototype chain of `scope` (WorkerGlobalScope.prototype and so on) where it is configurable, so it cannot come back through a prototype. Stops before Object.prototype. */
function removeFromChain(scope: object, key: string): void {
  let o: object | null = Object.getPrototypeOf(scope);
  for (let i = 0; o && o !== Object.prototype && i < 8; i++, o = Object.getPrototypeOf(o)) {
    try {
      if (Object.prototype.hasOwnProperty.call(o, key)) Reflect.deleteProperty(o, key);
    } catch {
      /* not configurable: the instance is shadowed below */
    }
  }
}

/** Removes the globals above from `scope` (the worker's `self`, or a test double). Returns the names that could not be removed. */
export function lockdownScope(scope: object): string[] {
  const failed: string[] = [];
  for (const key of REMOVED_GLOBALS) {
    // Own property first, then the prototype levels, then (if something is left) a shadow on the instance.
    try {
      Reflect.deleteProperty(scope, key);
    } catch {
      /* handled by remove() */
    }
    removeFromChain(scope, key);
    if (!remove(scope, key)) failed.push(key);
  }
  const nav = (scope as Scope)['navigator'];
  if (nav && typeof nav === 'object') {
    // Methods live on the prototype of the worker's navigator.
    let o: object | null = nav;
    for (let i = 0; o && i < 3; i++, o = Object.getPrototypeOf(o)) {
      for (const key of REMOVED_NAVIGATOR) if (Object.prototype.hasOwnProperty.call(o, key) && !remove(o, key)) failed.push(`navigator.${key}`);
    }
  }
  return failed;
}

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
