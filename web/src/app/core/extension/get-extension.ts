import { DOCUMENT, PlatformLocation } from '@angular/common';
import { Injectable, InjectionToken, computed, inject, isDevMode, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ExtensionBridge } from './extension-bridge';
import { STORE_LISTING_LIVE } from './extension-ids';

export const EXTENSION_TIP_KEY = 'morph.extension-tip';
export const EXTENSION_TIP_DISMISSED = 'dismissed';

/** The part of `navigator.userAgentData` that Morph reads (Chromium only; Firefox and Safari do not have it). */
export interface UserAgentData {
  readonly brands?: readonly { readonly brand?: string }[];
  readonly mobile?: boolean;
  readonly platform?: string;
}

const DESKTOP_PLATFORMS: readonly string[] = ['Windows', 'macOS', 'Linux', 'Chrome OS', 'Chromium OS'];

/**
 * Whether this is a Chromium browser on a computer, the only place the Chrome Web Store build can be installed. The platform is
 * checked as well as `mobile`, because an Android tablet reports `mobile: false`. No user-agent string parsing: without
 * `userAgentData` the answer is no.
 */
export function isDesktopChromium(ua: UserAgentData | null | undefined): boolean {
  return !!ua && ua.mobile === false && DESKTOP_PLATFORMS.includes(ua.platform ?? '') && !!ua.brands?.some((b) => b.brand === 'Chromium');
}

/** Production points to the store only once the listing is public; development builds always may. */
export function listingShown(dev: boolean, live: boolean = STORE_LISTING_LIVE): boolean {
  return dev || live;
}

/** What a share to the installed app puts in the address (`share_target` in manifest.webmanifest) until the Open page removes it. */
const SHARE_PARAMS = ['title', 'text', 'url'] as const;

/** Whether the address still holds something the person shared. */
export function holdsSharedText(search: string): boolean {
  const q = new URLSearchParams(search);
  return SHARE_PARAMS.some((p) => !!q.get(p));
}

/** Override in tests. */
export const USER_AGENT_DATA = new InjectionToken<UserAgentData | null>('USER_AGENT_DATA', {
  providedIn: 'root',
  factory: () => (inject(DOCUMENT).defaultView?.navigator as { userAgentData?: UserAgentData } | undefined)?.userAgentData ?? null,
});

/** Override in tests. */
export const LISTING_SHOWN = new InjectionToken<boolean>('LISTING_SHOWN', { providedIn: 'root', factory: () => listingShown(isDevMode()) });

/**
 * Decides whether Morph offers its browser extension (docs/design/2026-12-22-get-extension.md). The extension is asked once per
 * page load, with a content-free message, and only where the offer could show at all. The browser adds the page's address to every
 * message (`sender.url`), so the question waits until the first navigation is over and no shared text is left in the address. The answer stays in memory; nothing is counted.
 */
@Injectable({ providedIn: 'root' })
export class GetExtension {
  private readonly win = inject(DOCUMENT).defaultView;
  private readonly router = inject(Router);
  /** The live address of the page (the browser's own, not the router's idea of it). */
  private readonly address = inject(PlatformLocation);
  private readonly _presence = signal<'unknown' | 'present' | 'absent'>('unknown');
  readonly presence = this._presence.asReadonly();
  private readonly dismissed = signal(this.readDismissed());
  /** The menu entry: a browser that can install the extension and does not have it. */
  readonly offered = computed(() => this._presence() === 'absent');
  /** The home page tile: the same, until the person hides it. */
  readonly tip = computed(() => this.offered() && !this.dismissed());

  constructor() {
    if (!inject(LISTING_SHOWN) || !isDesktopChromium(inject(USER_AGENT_DATA))) return;
    const bridge = inject(ExtensionBridge);
    // Without chrome.runtime no installed extension lists this page, so the answer is known before the first paint.
    if (!bridge.available) this._presence.set('absent');
    else this.whenAddressClean(() => void bridge.isPresent().then((there) => this._presence.set(there ? 'present' : 'absent')));
  }

  /** Runs `then` once, when no navigation is running, at least one has finished and the address holds no shared text. */
  private whenAddressClean(then: () => void): void {
    const ready = () => this.router.navigated && !this.router.currentNavigation() && !holdsSharedText(this.address.search);
    if (ready()) return then();
    let done = false;
    const sub = this.router.events.subscribe(() => {
      // The router reports the end of a navigation just before it is idle, and the Open page starts its clean-up while it opens.
      setTimeout(() => {
        if (done || !ready()) return;
        done = true;
        sub.unsubscribe();
        then();
      });
    });
  }

  dismiss(): void {
    this.dismissed.set(true);
    try { this.win?.localStorage.setItem(EXTENSION_TIP_KEY, EXTENSION_TIP_DISMISSED); } catch { /* storage blocked: hidden until the next load */ }
  }

  private readDismissed(): boolean {
    try { return this.win?.localStorage.getItem(EXTENSION_TIP_KEY) === EXTENSION_TIP_DISMISSED; } catch { return false; }
  }
}
