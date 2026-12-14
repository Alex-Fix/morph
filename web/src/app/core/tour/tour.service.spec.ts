import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { BANNER_KEY, TOUR_KEY, TourService } from './tour.service';

const make = () => { TestBed.resetTestingModule(); TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] }); return TestBed.inject(TourService); };

describe('TourService invitation', () => {
  beforeEach(() => localStorage.clear());

  it('shows the invitation to a new visitor', () => {
    expect(make().showBanner()).toBe(true);
  });
  it('hides it for good once dismissed', () => {
    const s = make();
    s.dismissBanner();
    expect(s.showBanner()).toBe(false);
    expect(localStorage.getItem(BANNER_KEY)).toBe('dismissed');
    expect(make().showBanner()).toBe(false);
  });
  it('does not show it to someone who finished the tour', () => {
    localStorage.setItem(TOUR_KEY, 'done');
    expect(make().showBanner()).toBe(false);
  });
  it('ends the tour and remembers it when finished, and forgets on reset', async () => {
    const s = make();
    await s.start();
    expect(s.active()).toBe(true);
    for (let i = 0; i < s.steps.length; i++) await s.next();
    expect(s.active()).toBe(false);
    expect(s.finished()).toBe(true);
    s.reset();
    expect(s.finished()).toBe(false);
  });
  it('keeps the tour state when it is finished and remembers that in storage', async () => {
    const s = make();
    await s.start();
    for (let i = 0; i < s.steps.length; i++) await s.next();
    expect(localStorage.getItem(TOUR_KEY)).toBe('done');
    s.dismissBanner();
    s.reset();
    expect(s.showBanner()).toBe(false);
  });
  it('still works when storage is blocked', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const s = make();
    expect(s.showBanner()).toBe(true);
    expect(() => s.dismissBanner()).not.toThrow();
    expect(s.showBanner()).toBe(false);
    get.mockRestore();
    set.mockRestore();
  });
});
