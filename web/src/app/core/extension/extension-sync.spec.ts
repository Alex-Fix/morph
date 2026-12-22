import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolPrefs } from '../tools/tool-prefs';
import { ExtensionBridge } from './extension-bridge';
import { ExtensionSync, SYNC_DELAY_MS } from './extension-sync';
import { toolsRequest } from './extension-protocol';

describe('toolsRequest', () => {
  it('carries ids only, capped', () => {
    const many = Array.from({ length: 40 }, (_, i) => `t${i}`);
    const r = toolsRequest(many, ['json']);
    expect(Object.keys(r).sort()).toEqual(['pinned', 'recent', 'type', 'v']);
    expect(r.pinned).toHaveLength(24);
    expect(r).toMatchObject({ v: 1, type: 'morph.tools', recent: ['json'] });
  });
});

describe('ExtensionSync', () => {
  const syncTools = vi.fn(() => Promise.resolve());
  function setup(available: boolean) {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: ExtensionBridge, useValue: { available, syncTools } }] });
    const prefs = TestBed.inject(ToolPrefs);
    TestBed.inject(ExtensionSync);
    return prefs;
  }
  beforeEach(() => { vi.useFakeTimers(); syncTools.mockClear(); });
  afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

  it('sends the lists once after a burst of changes', () => {
    const prefs = setup(true);
    TestBed.tick();
    prefs.toggleFavorite('json');
    TestBed.tick();
    prefs.visit('hash');
    TestBed.tick();
    vi.advanceTimersByTime(SYNC_DELAY_MS + 10);
    expect(syncTools).toHaveBeenCalledTimes(1);
    expect(syncTools).toHaveBeenCalledWith(['json'], ['hash']);
  });

  it('sends nothing when no extension can be reached', () => {
    const prefs = setup(false);
    TestBed.tick();
    prefs.toggleFavorite('json');
    TestBed.tick();
    vi.advanceTimersByTime(SYNC_DELAY_MS + 10);
    expect(syncTools).not.toHaveBeenCalled();
  });
});
