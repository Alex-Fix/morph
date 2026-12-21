// Which pages may ask for a payload. The manifest's match patterns ignore the port, so the exact origin is checked
// here again on every message (sender.origin comes from the browser and cannot be set by the page).

export const MORPH_ORIGIN = "https://morph.alexfix.dev";

/** Match patterns for externally_connectable. Development builds also accept a local Morph on any port. */
export function connectableMatches(dev: boolean): string[] {
  return dev ? [`${MORPH_ORIGIN}/*`, "http://127.0.0.1/*", "http://localhost/*"] : [`${MORPH_ORIGIN}/*`];
}

/** `http://127.0.0.1` or `http://localhost`, with or without a port; nothing else (no userinfo, no look-alike). */
export const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/;

/**
 * `local` is LOCAL_ORIGIN in a development build and undefined in the store build: the background script passes it
 * as `__DEV__ ? LOCAL_ORIGIN : undefined`, so the bundler drops the pattern (and its host names) from the store build.
 */
export function isAllowedOrigin(origin: unknown, local?: RegExp): boolean {
  if (typeof origin !== "string") return false;
  if (origin === MORPH_ORIGIN) return true;
  return local?.test(origin) ?? false;
}
