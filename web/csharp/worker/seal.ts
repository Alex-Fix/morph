/**
 * Takes everything away from a C# worker that its code could use to reach the network, storage or the page, after the
 * .NET runtime has started. C# reaches the worker's globals through reflection on .NET's JavaScript interop library,
 * so whatever is left here is what user code has. See docs/design/2026-12-23-csharp-sandbox.md.
 */
import { lockdownScope } from '../../src/app/core/sandbox/scope-lockdown';

/** Removed by name first, so a failure is reported even if the allowlist below ever changes. */
const REMOVED = ['WebSocketStream', 'FontFace', 'fonts', 'fetchLater', 'getDotnetRuntime', 'dotnetSidecar', 'postMessage', 'onmessage', 'close', 'Notification', 'navigator'];

/** The only globals that stay: the language itself and what the runtime uses while a program runs. */
const KEEP = new Set([
  ...['Object', 'Function', 'Array', 'Number', 'parseFloat', 'parseInt', 'Infinity', 'NaN', 'undefined', 'Boolean', 'String', 'Symbol', 'Date', 'Promise', 'RegExp', 'Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'SuppressedError', 'globalThis', 'JSON', 'Math', 'Intl', 'ArrayBuffer', 'Atomics', 'Uint8Array', 'Int8Array', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'Uint8ClampedArray', 'BigUint64Array', 'BigInt64Array', 'DataView', 'Map', 'BigInt', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'Proxy', 'Reflect', 'FinalizationRegistry', 'Iterator', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'escape', 'unescape', 'eval', 'isFinite', 'isNaN', 'WebAssembly', 'SharedArrayBuffer'],
  ...['self', 'console', 'performance', 'crypto', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'TextDecoder', 'TextEncoder', 'constructor', 'removeEventListener'],
]);

/** Removes the network, storage and page access from `scope`. Returns the names that are still there. */
export function sealScope(scope: object): string[] {
  const left = lockdownScope(scope, REMOVED);
  for (let o: object | null = scope; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const key of Object.getOwnPropertyNames(o)) {
      if (KEEP.has(key)) continue;
      try {
        delete (o as Record<string, unknown>)[key];
      } catch {
        /* checked below */
      }
    }
  }
  for (let o: object | null = scope; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const key of Object.getOwnPropertyNames(o)) {
      // What the browser does not let go of is fine only as a plain value (a shadow left by lockdownScope, TEMPORARY, PERSISTENT).
      if (KEEP.has(key)) continue;
      const d = Object.getOwnPropertyDescriptor(o, key);
      // An accessor has no `value`, which must not read as "undefined": its getter may hand out anything.
      if (d && !('value' in d && ['undefined', 'number'].includes(typeof d.value))) left.push(key);
    }
  }
  return left;
}

/**
 * Empties .NET's own bridge object (`INTERNAL`: dynamicImport, httpFetch, wsCreate, getDotnetInstance and so on).
 * C# looks these up by name in this very object at the moment of the call. Nothing our hosts do needs any of them.
 */
export function sealInternal(internal: object): string[] {
  for (const key of Reflect.ownKeys(internal)) Reflect.deleteProperty(internal, key);
  Object.setPrototypeOf(internal, null);
  Object.freeze(internal);
  return Reflect.ownKeys(internal).map(String);
}

/**
 * True when the browser enforces the sandbox policy on this worker. `data:` is allowed by the site's own policy and
 * never leaves the device, so without the stricter header this fetch succeeds and the worker must not be used.
 */
export async function policyIsStrict(): Promise<boolean> {
  let listener!: EventListener;
  let anyReport = false;
  // Firefox reports the violation a moment after the fetch has failed.
  const reported = new Promise<boolean>((resolve) => {
    listener = (e) => {
      anyReport = true;
      const { disposition, originalPolicy } = e as SecurityPolicyViolationEvent;
      if (disposition === 'enforce' && originalPolicy.split(';').map((d) => d.trim()).filter(Boolean).sort().join(';') === SANDBOX_POLICY) resolve(true);
    };
    self.addEventListener('securitypolicyviolation', listener);
  });
  try {
    await fetch('data:,');
    return false;
  } catch {
    const reportedWithin = (ms: number) => Promise.race([reported, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
    if (await reportedWithin(REPORT_MS)) return true;
    // A browser that has reported anything by now is judged by its reports alone.
    // The refused eval() and data: fetch do not show that the site itself is out of reach, so that is tried too: the worker's own script.
    if (!anyReport && evalRefusedBy("script-src 'wasm-unsafe-eval'") && (await isRefused(self.location.href)) && !anyReport) return true;
    return await reportedWithin(2000 - REPORT_MS);
  } finally {
    self.removeEventListener('securitypolicyviolation', listener);
  }
}

/** False also when there is no answer in time: a request that is on its way was not refused. */
function isRefused(url: string): Promise<boolean> {
  const answer = fetch(url).then(
    () => false,
    () => true,
  );
  return Promise.race([answer, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000 - REPORT_MS))]);
}

/** How long a report may take before the weaker proof counts. Browsers that report are expected well within it. */
const REPORT_MS = 250;

/**
 * Playwright's WebKit up to 26.6 blocks the fetch but reports no violation inside a worker. Their error for a refused eval() quotes the
 * directive in force, and the site's own is a different one. It is weaker than a report, which quotes the whole policy: it
 * shows the script rules only, so it counts only together with refused fetches and where nothing was reported.
 */
function evalRefusedBy(directive: string): boolean {
  try {
    (0, eval)('0');
    return false;
  } catch (e) {
    return e instanceof EvalError && e.message.includes(`Content Security Policy directive: "${directive}"`);
  }
}

/** The directives of `buildSandboxCsp` (web/scripts/csp-lib.mjs), sorted. */
export const SANDBOX_POLICY = "default-src 'none';script-src 'wasm-unsafe-eval'";
