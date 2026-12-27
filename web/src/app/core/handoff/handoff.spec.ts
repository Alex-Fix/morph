import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Handoff, MAX_HANDOFF, targetsFor } from './handoff';

describe('targetsFor', () => {
  it('lists real, ready tools and never the source itself', () => {
    for (const from of ['json', 'yaml', 'encode', 'hash', 'types', 'text']) {
      const t = targetsFor(from);
      expect(t.length, from).toBeGreaterThan(0);
      expect(t.some((x) => x.tool === from), from).toBe(false);
    }
    expect(targetsFor('json').some((x) => x.tool === 'types')).toBe(true);
    expect(targetsFor('nope')).toEqual([]);
  });
});

describe('Handoff', () => {
  let h: Handoff;
  const navigate = vi.fn(() => Promise.resolve(true));
  beforeEach(() => {
    navigate.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigate, url: '/' } }] });
    h = TestBed.inject(Handoff);
  });

  it('can replace the current history entry', () => {
    h.send('x', { tool: 'json', label: 'JSON' }, true);
    expect(navigate).toHaveBeenCalledWith(['/', 'json'], { replaceUrl: true });
  });

  it('hands text to the target once', () => {
    expect(h.send('{"a":1}', { tool: 'types', label: 'JSON to code types' })).toBe(true);
    expect(navigate).toHaveBeenCalledWith(['/', 'types'], { replaceUrl: false });
    expect(h.take('json')).toBeNull();
    expect(h.take('types')).toEqual({ text: '{"a":1}', mode: undefined });
    expect(h.take('types')).toBeNull();
  });
  it('carries the mode', () => {
    h.send('x', { tool: 'yaml', label: 'y', mode: 'json-to-yaml' });
    expect(h.take('yaml')?.mode).toBe('json-to-yaml');
  });
  it('forgets a few seconds after the page has opened, however long that took', async () => {
    let opened!: (ok: boolean) => void;
    navigate.mockReturnValueOnce(new Promise((r) => { opened = r; }));
    h.send('slow', { tool: 'qr', label: 'q' });
    expect(h.take('qr', Date.now() + 60_000)?.text).toBe('slow');
    navigate.mockReturnValueOnce(new Promise((r) => { opened = r; }));
    h.send('x', { tool: 'qr', label: 'q' });
    opened(true);
    await new Promise((r) => setTimeout(r));
    expect(h.take('qr', Date.now() + 11_000)).toBeNull();
  });
  it('drops the text when the move is cancelled', async () => {
    navigate.mockReturnValueOnce(Promise.resolve(false));
    h.send('x', { tool: 'qr', label: 'q' });
    await Promise.resolve();
    expect(h.take('qr')).toBeNull();
  });
  it('refuses empty or huge text', () => {
    expect(h.send('', { tool: 'qr', label: 'q' })).toBe(false);
    expect(h.send('x'.repeat(MAX_HANDOFF + 1), { tool: 'qr', label: 'q' })).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
