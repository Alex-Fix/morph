import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './app';
import { CHROME_RUNTIME } from './core/extension/extension-bridge';
import { STORE_LISTING_URL } from './core/extension/extension-ids';
import { EXTENSION_TIP_KEY, GetExtension, LISTING_SHOWN, USER_AGENT_DATA } from './core/extension/get-extension';

describe('menu entry of the browser extension', () => {
  beforeEach(() => {
    localStorage.removeItem(EXTENSION_TIP_KEY);
    Element.prototype.scrollIntoView ??= () => undefined; // jsdom has none; the palette calls it
  });
  afterEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));

  function open(shown: boolean) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
        { provide: CHROME_RUNTIME, useValue: null },
        { provide: USER_AGENT_DATA, useValue: { brands: [{ brand: 'Chromium' }], mobile: false, platform: 'Windows' } },
        { provide: LISTING_SHOWN, useValue: shown },
      ],
    });
    const f = TestBed.createComponent(App);
    const link = () => { f.detectChanges(); return (f.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(`nav .foot a[href="${STORE_LISTING_URL}"]`); };
    return link;
  }

  it('links to the store in a new tab without an opener, and stays after the tile is dismissed', () => {
    const link = open(true);
    expect(link()!.textContent).toContain('Browser extension');
    expect(link()!.textContent).toContain('(opens in a new tab)');
    expect(link()!.target).toBe('_blank');
    expect(link()!.rel).toBe('noopener noreferrer');
    const get = TestBed.inject(GetExtension);
    get.dismiss();
    expect(get.tip()).toBe(false);
    expect(link()).not.toBeNull();
  });

  it('is not there while the listing is hidden', () => {
    expect(open(false)()).toBeNull();
  });
});
