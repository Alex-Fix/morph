import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUpdate } from './app-update';

function setup(enabled = true) {
  const versionUpdates = new Subject<unknown>();
  const unrecoverable = new Subject<unknown>();
  const sw = { isEnabled: enabled, versionUpdates, unrecoverable, checkForUpdate: vi.fn().mockResolvedValue(true), activateUpdate: vi.fn().mockResolvedValue(true) };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: SwUpdate, useValue: sw }] });
  return { sw, versionUpdates, unrecoverable, update: TestBed.inject(AppUpdate) };
}

describe('AppUpdate', () => {
  beforeEach(() => vi.useRealTimers());

  it('shows the prompt only when a version is ready', () => {
    const { update, versionUpdates } = setup();
    update.start();
    versionUpdates.next({ type: 'VERSION_DETECTED' });
    expect(update.ready()).toBe(false);
    versionUpdates.next({ type: 'VERSION_READY' });
    expect(update.ready()).toBe(true);
    update.dismiss();
    expect(update.ready()).toBe(false);
  });
  it('flags a damaged install', () => {
    const { update, unrecoverable } = setup();
    update.start();
    unrecoverable.next({});
    expect(update.broken()).toBe(true);
  });
  it('does nothing when the service worker is off (development)', async () => {
    const { update, sw, versionUpdates } = setup(false);
    update.start();
    versionUpdates.next({ type: 'VERSION_READY' });
    await update.check();
    expect(update.ready()).toBe(false);
    expect(sw.checkForUpdate).not.toHaveBeenCalled();
  });
  it('checks for updates once at a time and survives errors', async () => {
    const { update, sw } = setup();
    sw.checkForUpdate.mockRejectedValueOnce(new Error('offline'));
    await update.check();
    await Promise.all([update.check(), update.check()]);
    expect(sw.checkForUpdate).toHaveBeenCalledTimes(2);
  });
});
