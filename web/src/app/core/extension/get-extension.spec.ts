import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHROME_RUNTIME, ChromeRuntime } from './extension-bridge';
import { EXTENSION_IDS, STORE_LISTING_LIVE } from './extension-ids';
import { EXTENSION_TIP_KEY, GetExtension, LISTING_SHOWN, USER_AGENT_DATA, UserAgentData, isDesktopChromium, listingShown } from './get-extension';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const CHROME: UserAgentData = { brands: [{ brand: 'Not=A?Brand' }, { brand: 'Chromium' }, { brand: 'Google Chrome' }], mobile: false, platform: 'Windows' };

function make(o: { runtime?: ChromeRuntime | null; ua?: UserAgentData | null; shown?: boolean } = {}) {
  TestBed.configureTestingModule({
    providers: [
      { provide: CHROME_RUNTIME, useValue: o.runtime ?? null },
      { provide: EXTENSION_IDS, useValue: [A, B] },
      { provide: USER_AGENT_DATA, useValue: o.ua === undefined ? CHROME : o.ua },
      { provide: LISTING_SHOWN, useValue: o.shown ?? true },
    ],
  });
  return TestBed.inject(GetExtension);
}
const flush = () => new Promise((r) => setTimeout(r));

beforeEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));
afterEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));

describe('isDesktopChromium', () => {
  it('accepts Chromium browsers on a computer', () => {
    for (const platform of ['Windows', 'macOS', 'Linux', 'Chrome OS', 'Chromium OS']) expect(isDesktopChromium({ ...CHROME, platform }), platform).toBe(true);
    expect(isDesktopChromium({ ...CHROME, brands: [{ brand: 'Chromium' }, { brand: 'Microsoft Edge' }] })).toBe(true);
  });
  it('refuses phones, tablets, other browsers and missing data', () => {
    expect(isDesktopChromium(null)).toBe(false);
    expect(isDesktopChromium({})).toBe(false);
    expect(isDesktopChromium({ ...CHROME, mobile: true })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, mobile: undefined })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, platform: 'Android' })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, platform: '' })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, brands: [{ brand: 'Other' }] })).toBe(false);
  });
});

describe('listingShown', () => {
  it('follows the flag in production and ignores it in development', () => {
    expect(listingShown(false, false)).toBe(false);
    expect(listingShown(false, true)).toBe(true);
    expect(listingShown(true, false)).toBe(true);
    expect(listingShown(false)).toBe(STORE_LISTING_LIVE);
  });
});

describe('GetExtension', () => {
  it('knows at once that there is no extension when chrome.runtime is missing', () => {
    const g = make();
    expect(g.presence()).toBe('absent');
    expect(g.offered()).toBe(true);
    expect(g.tip()).toBe(true);
  });

  it('offers nothing, and asks nothing, while the listing is hidden or on another kind of browser', () => {
    const sendMessage = vi.fn();
    for (const o of [{ shown: false }, { ua: null }, { ua: { ...CHROME, mobile: true } }]) {
      const g = make({ runtime: { sendMessage }, ...o });
      expect(g.offered()).toBe(false);
      expect(g.tip()).toBe(false);
      TestBed.resetTestingModule();
    }
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends only a content-free ping and hides everything when one extension answers, even with unsupported', async () => {
    const runtime: ChromeRuntime = {
      sendMessage: vi.fn((id: string, _m: unknown, cb: (r?: unknown) => void) => {
        runtime.lastError = id === A ? { message: 'none' } : undefined;
        cb(id === A ? undefined : { ok: false, v: 1, error: 'unsupported' });
      }),
    };
    const g = make({ runtime });
    expect(g.presence()).toBe('unknown');
    expect(g.offered()).toBe(false);
    await flush();
    expect(g.presence()).toBe('present');
    expect(g.offered()).toBe(false);
    expect(g.tip()).toBe(false);
    expect(vi.mocked(runtime.sendMessage).mock.calls.map((c) => [c[0], c[1]])).toEqual([[A, { v: 1, type: 'morph.ping' }], [B, { v: 1, type: 'morph.ping' }]]);
  });

  it('treats an error or a malformed answer as absent', async () => {
    for (const answer of [undefined, null, 'yes', {}, { ok: true }, { v: 1 }, { v: 2, ok: true }]) {
      const g = make({ runtime: { sendMessage: (_i, _m, cb) => cb(answer) } });
      await flush();
      expect(g.presence(), JSON.stringify(answer)).toBe('absent');
      TestBed.resetTestingModule();
    }
  });

  it('gives up after 8 seconds without an answer', async () => {
    vi.useFakeTimers();
    try {
      const g = make({ runtime: { sendMessage: () => undefined } });
      await vi.advanceTimersByTimeAsync(7999);
      expect(g.presence()).toBe('unknown');
      await vi.advanceTimersByTimeAsync(1);
      expect(g.presence()).toBe('absent');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the menu entry after the tip is dismissed, and remembers it', () => {
    const g = make();
    g.dismiss();
    expect(g.tip()).toBe(false);
    expect(g.offered()).toBe(true);
    expect(localStorage.getItem('morph.extension-tip')).toBe('dismissed');
    TestBed.resetTestingModule();
    expect(make().tip()).toBe(false);
  });
});
