import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotesSheet, SheetMusic } from './notes-sheet';
import { BarBox, Drawn } from './notes-sheet-index';
import { STAFF } from './notes-staff';

/** Twelve bars, two in a line of 100 pixels; one note in each, a second long. */
const boxes = (): BarBox[] => Array.from({ length: 12 }, (_, i) => ({ x: (i % 2) * 150, y: Math.floor(i / 2) * 100, width: 150, height: 90, line: Math.floor(i / 2) }));
const written = Array.from({ length: 12 }, (_, i) => ({ voice: 1, at: i * 96, to: i * 96 + 96, midi: 60, start: i, end: i + 1 }));
const music = (xml = '<a/>', of: object = written): SheetMusic => ({ xml, bars: 12, written, of });

describe('NotesSheet', () => {
  let heads: HTMLElement[] = [];
  const staff = {
    load: vi.fn(async (_xml: string) => undefined), render: vi.fn(), clear: vi.fn(),
    drawn: vi.fn((): Drawn => { heads = written.map(() => document.createElement('i')); return { bars: boxes(), notes: written.map((w, i) => ({ voice: 1, at: w.at, midi: 60, head: () => heads[i] })) }; }),
  };
  const make = vi.fn(async () => staff);
  let now = 10_000;
  beforeEach(() => {
    vi.clearAllMocks();
    now = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    TestBed.configureTestingModule({ providers: [{ provide: STAFF, useValue: make }] });
  });
  afterEach(() => vi.restoreAllMocks());

  async function setup(inputs: Record<string, unknown> = {}) {
    const f = TestBed.createComponent(NotesSheet);
    const set = async (values: Record<string, unknown>) => { for (const [k, v] of Object.entries(values)) f.componentRef.setInput(k, v); await f.whenStable(); };
    const el = f.nativeElement as HTMLElement;
    f.componentRef.setInput('music', music());
    f.detectChanges();
    const box = el.querySelector('.box') as HTMLElement;
    let top = 0;
    Object.defineProperty(box, 'clientHeight', { value: 250 });
    Object.defineProperty(box, 'scrollHeight', { value: 600 });
    Object.defineProperty(box, 'scrollTop', { get: () => top, set: (v: number) => { top = v; queueMicrotask(() => box.dispatchEvent(new Event('scroll'))); } });
    const chosen: number[] = [];
    f.componentInstance.chosen.subscribe((b) => chosen.push(b));
    await set(inputs);
    const drawn = async (times: number) => { await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(times)); await new Promise((r) => setTimeout(r)); await f.whenStable(); };
    await drawn(1);
    const scroll = async (y: number) => { box.scrollTop = y; await new Promise((r) => setTimeout(r)); await f.whenStable(); };
    return { f, el, box, set, drawn, scroll, chosen, top: () => top, lit: () => heads.flatMap((h, i) => (h.classList.contains('np-lit') ? [i] : [])) };
  }

  it('marks the bar and the notes at the place, and nothing at the start', async () => {
    const p = await setup();
    expect(p.el.querySelector('.now')).toBeNull();
    expect(p.lit()).toEqual([]);
    await p.set({ position: 3.2, current: 3 });
    const mark = p.el.querySelector<HTMLElement>('.now')!;
    expect([mark.style.left, mark.style.top]).toEqual(['150px', '100px']);
    expect(p.lit()).toEqual([3]);
    await p.set({ position: 4, current: 4 });
    expect(p.lit()).toEqual([4]);
    await p.set({ position: null, current: null });
    expect(p.lit()).toEqual([]);
  });
  it('underlines the repeated bars', async () => {
    const p = await setup({ repeat: { first: 2, last: 4 } });
    expect(p.el.querySelectorAll('.again')).toHaveLength(3);
  });
  it('says which bar was clicked', async () => {
    const p = await setup();
    p.el.querySelector('.page')!.dispatchEvent(new MouseEvent('click', { clientX: 200, clientY: 130, bubbles: true }));
    expect(p.chosen).toEqual([3]);
  });
  it('scrolls when the line after the one that plays is out of view, and stops when the person scrolls', async () => {
    const p = await setup();
    await p.set({ position: 1, current: 1 });
    expect(p.top()).toBe(0); // two lines fit
    await p.set({ position: 2, current: 2 });
    expect(p.top()).toBe(92);
    await p.scroll(350);
    await p.set({ position: 4, current: 4 });
    expect(p.top()).toBe(350);
    now += 4000; // long enough, but bar 6 is out of view
    await p.set({ position: 5, current: 5 });
    expect(p.top()).toBe(350);
    await p.set({ jump: 1 });
    expect(p.top()).toBe(192);
  });
  it('does not make room for a line that is not played when bars are repeated', async () => {
    const p = await setup({ repeat: { first: 2, last: 3 } });
    await p.set({ position: 2, current: 2 });
    expect(p.top()).toBe(0);
  });
  it('offers the way back to the bar that plays only while the person has scrolled away from it', async () => {
    const p = await setup({ position: 1, current: 1 });
    const back = () => p.el.querySelector<HTMLButtonElement>('.back');
    expect(back()).toBeNull();
    await p.scroll(350);
    expect(back()!.textContent).toBe('Show the playing bar');
    back()!.click();
    await p.f.whenStable();
    expect(p.top()).toBe(0);
    expect(back()).toBeNull();
    await p.set({ position: 4, current: 4 });
    expect(p.top()).toBe(192);
  });
  it('draws again for other music, with the marks at the same place, and only once for changes that come together', async () => {
    const p = await setup({ position: 8.5, current: 8 });
    await p.set({ music: music('<b/>') });
    await p.set({ music: music('<c/>') });
    expect(p.el.textContent).toContain('Drawing the sheet music');
    // The drawing on the page is of the old bars: nothing on it is marked meanwhile.
    expect(p.el.querySelector('.now')).toBeNull();
    expect(p.lit()).toEqual([]);
    await p.drawn(2);
    expect(staff.load.mock.calls.map((c) => c[0])).toEqual(['<a/>', '<c/>']);
    expect(p.lit()).toEqual([8]);
    expect(p.top()).toBe(350);
    expect(p.el.textContent).not.toContain('Drawing the sheet music');
  });
  it('keeps the bars that the person looks at when the size changes, and does not read the music again', async () => {
    const p = await setup();
    await p.scroll(200);
    await p.set({ zoom: 1.25 });
    await p.drawn(2);
    expect(staff.render).toHaveBeenLastCalledWith(1.25);
    expect(staff.load).toHaveBeenCalledTimes(1);
    expect(p.top()).toBe(192);
  });
  it('starts at the top for another result also when its first drawing was given up', async () => {
    const p = await setup();
    await p.scroll(200);
    let loaded!: () => void;
    staff.load.mockImplementationOnce(() => new Promise((r) => (loaded = () => r(undefined))));
    await p.set({ music: music('<b/>', {}) });
    await vi.waitFor(() => expect(staff.load).toHaveBeenCalledTimes(2));
    await p.set({ shown: false });
    loaded();
    await new Promise((r) => setTimeout(r));
    await p.set({ shown: true });
    await p.drawn(2);
    expect(p.top()).toBe(0);
  });
  it('starts at the top for another result, and shows nothing of the one before meanwhile', async () => {
    const p = await setup();
    await p.scroll(200);
    await p.set({ music: music('<b/>', {}) });
    expect(p.el.querySelector('.stale')).not.toBeNull();
    await p.drawn(2);
    expect(p.el.querySelector('.stale')).toBeNull();
    expect(p.top()).toBe(0);
  });
  it('does not draw while it is not shown', async () => {
    const p = await setup();
    await p.set({ shown: false });
    await p.set({ music: music('<b/>') });
    await new Promise((r) => setTimeout(r, 350));
    expect(staff.render).toHaveBeenCalledTimes(1);
    await p.set({ shown: true });
    await p.drawn(2);
  });
  it('says so when it cannot be drawn, and tries again with other music', async () => {
    const p = await setup();
    staff.load.mockRejectedValueOnce(new Error('x'));
    await p.set({ music: music('<b/>') });
    await vi.waitFor(() => expect(p.el.querySelector('[role=alert]')?.textContent).toContain('could not be drawn'));
    expect(p.el.querySelector('.now')).toBeNull();
    await p.set({ music: music('<c/>') });
    await p.drawn(2);
    expect(p.el.querySelector('[role=alert]')).toBeNull();
  });
});
