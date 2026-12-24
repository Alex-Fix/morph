import { InjectionToken, isDevMode } from '@angular/core';

/**
 * Ids of the browser extensions Morph accepts content from (see docs/design/extension/protocol.md).
 * A Chrome extension id is 32 letters from a to p.
 *
 * DEV_EXTENSION_ID is the id of the development build of the extension: the `key` in extension/src/manifest.ts (DEV_KEY) gives every
 * unpacked copy this id (extension-ids.spec.ts checks it against that key). A production build of Morph never asks it (the
 * one-time id would otherwise go to a publicly known development id); development builds and tests do.
 * Tests and stand-ins override the list with EXTENSION_IDS.
 */
export const DEV_EXTENSION_ID = 'ndmgkmeiackklakhpkofebmjhapeffej';

/** The id the Chrome Web Store gave the Morph extension (the store holds the item's key; the store build carries no `key`). */
export const CHROME_STORE_ID = 'mhjaaekinpgomcahnpajockmnbookajk';

/** Ids of the published extension: the only ids a production build accepts. An Edge Add-ons id goes here once that listing exists. */
export const STORE_EXTENSION_IDS: readonly string[] = [CHROME_STORE_ID];

/** The public Chrome Web Store page of the extension. */
export const STORE_LISTING_URL = 'https://chromewebstore.google.com/detail/' + CHROME_STORE_ID;

/**
 * Whether production Morph may point people to the store listing (docs/design/2026-12-22-get-extension.md).
 * On since before the listing was public (owner, 2026-12-24): until then the link finds nothing in the store. Development builds ignore it.
 */
export const STORE_LISTING_LIVE: boolean = true;

/** Production Morph's origin; the same as MORPH_ORIGIN in extension/src/origins.ts (extension-ids.spec.ts checks it). */
export const MORPH_ORIGIN = 'https://morph.alexfix.dev';

export const EXTENSION_ID_PATTERN = /^[a-p]{32}$/;

/** The ids to try, in order. Anything that is not shaped like an extension id is dropped, and each id appears once. */
export function defaultExtensionIds(dev: boolean): readonly string[] {
  return dev ? [DEV_EXTENSION_ID, ...STORE_EXTENSION_IDS] : [...STORE_EXTENSION_IDS];
}

export function acceptedExtensionIds(ids: readonly string[] = defaultExtensionIds(isDevMode())): string[] {
  return [...new Set(ids.filter((id) => EXTENSION_ID_PATTERN.test(id)))];
}

/** Override in tests or a stand-in setup. */
export const EXTENSION_IDS = new InjectionToken<readonly string[]>('EXTENSION_IDS', { providedIn: 'root', factory: () => acceptedExtensionIds() });
