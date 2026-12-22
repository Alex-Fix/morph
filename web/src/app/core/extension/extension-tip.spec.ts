import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORE_LISTING_URL } from './extension-ids';
import { ExtensionTip } from './extension-tip';
import { GetExtension } from './get-extension';

describe('extension tip tile', () => {
  const presence = signal<'unknown' | 'present' | 'absent'>('unknown');
  const dismissed = signal(false);
  const get = { presence, tip: () => presence() === 'absent' && !dismissed(), dismiss: () => dismissed.set(true) };

  beforeEach(() => {
    vi.useFakeTimers();
    presence.set('unknown');
    dismissed.set(false);
    TestBed.configureTestingModule({ providers: [{ provide: GetExtension, useValue: get }] });
  });
  afterEach(() => { vi.useRealTimers(); document.getElementById('main')?.remove(); });

  const open = () => {
    const f = TestBed.createComponent(ExtensionTip);
    f.detectChanges();
    const tile = () => { f.detectChanges(); return (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.tip'); };
    return { f, tile };
  };

  it('shows at once when the answer is already known, with a safe link to the store', () => {
    presence.set('absent');
    const link = open().tile()!.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(STORE_LISTING_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toContain('(opens in a new tab)');
  });

  it('shows when the answer comes within a second', () => {
    const { tile } = open();
    expect(tile()).toBeNull();
    vi.advanceTimersByTime(900);
    presence.set('absent');
    expect(tile()).not.toBeNull();
    vi.advanceTimersByTime(5000);
    expect(tile()).not.toBeNull();
  });

  it('does not pop in late, and shows on the next visit to the home page', () => {
    const first = open();
    vi.advanceTimersByTime(1000);
    presence.set('absent');
    expect(first.tile()).toBeNull();
    first.f.destroy();
    expect(open().tile()).not.toBeNull();
  });

  it('never shows when the extension is there', () => {
    presence.set('present');
    expect(open().tile()).toBeNull();
  });

  it('hides on the close button and moves focus to the main area', () => {
    const main = document.createElement('main');
    main.id = 'main';
    main.tabIndex = -1;
    document.body.append(main);
    presence.set('absent');
    const { tile } = open();
    const close = tile()!.querySelector('button')!;
    expect(close.getAttribute('aria-label')).toBe('Hide the extension tip');
    close.click();
    expect(tile()).toBeNull();
    expect(document.activeElement).toBe(main);
  });
});
