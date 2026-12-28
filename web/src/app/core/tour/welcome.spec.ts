import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../i18n/i18n';
import { I18n } from '../i18n/i18n.service';
import { TourService } from './tour.service';
import { Welcome } from './welcome';

describe('welcome dialog and the language offer', () => {
  const offer = signal<Lang | null>(null);
  const tour = { showBanner: signal(true), active: signal(false), dismissBanner: vi.fn(), start: vi.fn() };
  const showModal = vi.fn();
  const own = HTMLDialogElement.prototype.showModal;

  beforeEach(() => {
    vi.useFakeTimers();
    showModal.mockClear();
    HTMLDialogElement.prototype.showModal = showModal;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: I18n, useValue: { t: (s: string) => s, offer } }, { provide: TourService, useValue: tour }] });
  });
  afterEach(() => { vi.useRealTimers(); HTMLDialogElement.prototype.showModal = own; });

  const open = () => { const f = TestBed.createComponent(Welcome); f.detectChanges(); return f; };

  it('waits until the offer is gone, then appears', () => {
    offer.set('pt');
    const f = open();
    vi.advanceTimersByTime(10_000);
    expect(showModal).not.toHaveBeenCalled();
    offer.set(null);
    f.detectChanges();
    vi.advanceTimersByTime(1200);
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('comes after a moment when there is no offer', () => {
    offer.set(null);
    open();
    vi.advanceTimersByTime(1199);
    expect(showModal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(showModal).toHaveBeenCalledTimes(1);
  });
});
