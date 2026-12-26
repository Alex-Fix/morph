import { TestBed } from '@angular/core/testing';
import { NotesBarRow } from './notes-bar-row';

const WIDTH = 50;
const SHOWN = 300;

/** Forty bars, six of them in view: the test page has no layout of its own. */
async function setup() {
  const f = TestBed.createComponent(NotesBarRow);
  f.componentRef.setInput('count', 40);
  await f.whenStable();
  const row = f.nativeElement.querySelector('.bars') as HTMLElement;
  let left = 0;
  Object.defineProperty(row, 'scrollLeft', { get: () => left, set: (v: number) => { left = Math.max(0, v); queueMicrotask(() => row.dispatchEvent(new Event('scroll'))); } });
  const rect = (x: number, w: number) => ({ left: x, right: x + w }) as DOMRect;
  row.getBoundingClientRect = () => rect(0, SHOWN);
  [...row.children].forEach((b, i) => { b.getBoundingClientRect = () => rect(i * WIDTH - left, WIDTH); });
  const play = async (i: number | null) => { f.componentRef.setInput('current', i); await f.whenStable(); return left; };
  return { f, row, play, scroll: async (x: number) => { row.scrollLeft = x; await f.whenStable(); } };
}

describe('NotesBarRow', () => {
  let now = 10_000;
  beforeEach(() => { now = 10_000; vi.spyOn(performance, 'now').mockImplementation(() => now); });
  afterEach(() => vi.restoreAllMocks());

  it('follows the bar that plays', async () => {
    const { play } = await setup();
    expect(await play(5)).toBe(0);
    expect(await play(6)).toBe(6 * WIDTH - 8);
    expect(await play(12)).toBe(12 * WIDTH - 8);
  });
  it('stays where the person scrolled to, however long that takes', async () => {
    const { play, scroll } = await setup();
    await play(0);
    await scroll(1500);
    expect(await play(1)).toBe(1500);
    now += 60_000;
    expect(await play(2)).toBe(1500);
  });
  it('stays while the arrow keys move through the bars', async () => {
    const { row, play } = await setup();
    await play(5);
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(await play(6)).toBe(0);
  });
  it('follows again after a rest with the playing bar in view', async () => {
    const { play, scroll } = await setup();
    await play(0);
    await scroll(100);
    expect(await play(7)).toBe(100);
    now += 5000;
    expect(await play(8)).toBe(8 * WIDTH - 8);
  });
  it('follows again after a bar was chosen, and when playing starts anew', async () => {
    const { row, play, scroll } = await setup();
    await play(0);
    await scroll(1000);
    (row.children[22] as HTMLElement).click();
    await play(22);
    expect(await play(26)).toBe(26 * WIDTH - 8);
    await scroll(0);
    await play(null);
    expect(await play(30)).toBe(30 * WIDTH - 8);
  });
});
