import { InjectionToken } from '@angular/core';

/** What a share to the installed app puts in the address (`share_target` in manifest.webmanifest). */
const SHARE_PARAMS = ['title', 'text', 'url'] as const;

/** Whether an address query holds something the person shared (a repeated parameter counts when any of its values is filled). */
export function holdsSharedText(search: string): boolean {
  const q = new URLSearchParams(search);
  return SHARE_PARAMS.some((p) => q.getAll(p).some((v) => v !== ''));
}

/** The query this page was loaded with. Read when the app's code is first evaluated, before the router or a page can change the address. */
const LOADED_SEARCH = globalThis.location?.search ?? '';

/**
 * Whether this page was loaded with shared text in its address. Chrome gives an extension that address with every message
 * (`sender.url`), and it stays the loaded one even after `history.replaceState`, so cleaning the address does not help:
 * on such a page load `ExtensionBridge` sends nothing at all. Override in tests.
 */
export const SHARED_LOAD = new InjectionToken<boolean>('SHARED_LOAD', { providedIn: 'root', factory: () => holdsSharedText(LOADED_SEARCH) });
