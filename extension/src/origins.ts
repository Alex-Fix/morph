// Which pages may ask for a payload. The manifest's match patterns ignore the port, so the exact origin is checked
// here again on every message (sender.origin comes from the browser and cannot be set by the page).

export const MORPH_ORIGIN = "https://morph.alexfix.dev";

/** Match patterns for externally_connectable. Development builds also accept a local Morph on any port. */
export function connectableMatches(dev: boolean, devOrigin?: string): string[] {
  if (!dev) return [`${MORPH_ORIGIN}/*`];
  const matches = [`${MORPH_ORIGIN}/*`, "http://127.0.0.1/*", "http://localhost/*"];
  const extra = devOrigin === undefined ? undefined : devOriginPattern(devOrigin);
  if (extra !== undefined && !matches.includes(extra)) matches.push(extra);
  return matches;
}

/**
 * The match pattern for the one extra origin a development build may be told about with MORPH_ORIGIN (a LAN dev
 * site, for example). Undefined for the production origin and for a local origin, which are matched already.
 */
export function devOriginPattern(origin: string): string | undefined {
  if (origin === MORPH_ORIGIN) return undefined;
  const parts = /^(https?):\/\/([A-Za-z0-9.-]+)(?::[0-9]{1,5})?$/.exec(origin);
  if (parts === null) throw new Error(`not an origin: ${origin}`);
  return `${parts[1] ?? ""}://${parts[2] ?? ""}/*`;
}

/** `http://127.0.0.1` or `http://localhost`, with or without a port; nothing else (no userinfo, no look-alike). */
export const LOCAL_ORIGIN = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?$/;

/**
 * `local` is LOCAL_ORIGIN in a development build and undefined in the store build: the background script passes it
 * as `__DEV__ ? LOCAL_ORIGIN : undefined`, so the bundler drops the pattern (and its host names) from the store build.
 * `devMorph` is the exact origin given as MORPH_ORIGIN to a development build (also undefined in the store build).
 */
export function isAllowedOrigin(origin: unknown, local?: RegExp, devMorph?: string): boolean {
  if (typeof origin !== "string") return false;
  if (origin === MORPH_ORIGIN) return true;
  if (devMorph !== undefined && origin === devMorph) return true;
  return local?.test(origin) ?? false;
}
