import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultArea, resultView } from './result-view';

@Component({
  selector: 'app-host',
  imports: [ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) { <p role="alert">No</p> }
    <input id="width" type="text" /><button type="button" id="go">Go</button>
    @if (result()) { <section appResultArea aria-label="Result" aria-describedby="sum"><span id="sum">3 pages</span><a class="btn primary" href="#" download>Download</a></section> }`,
})
class Host {
  readonly area = viewChild(ResultArea);
  readonly view = resultView(this.area);
  readonly result = signal(false);
  readonly error = signal(false);
}

const SCREEN = 800;
type Call = { el: Element; options: ScrollIntoViewOptions };

describe('resultView', () => {
  const calls: Call[] = [];
  const proto = Element.prototype as { scrollIntoView?: unknown };
  const oldScroll = proto.scrollIntoView;
  let f: ReturnType<typeof TestBed.createComponent<Host>>;
  let el: HTMLElement;
  let outside: HTMLInputElement;

  const motion = (reduce: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce') }));
  const finish = async () => { f.componentInstance.result.set(true); f.componentInstance.view.show(); await f.whenStable(); };
  const area = () => el.querySelector('section')!;
  const sizes = (areaHeight: number, actionBottom: number) =>
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return (this.tagName === 'A' ? { top: actionBottom - 44, bottom: actionBottom, height: 44 } : { top: 0, bottom: areaHeight, height: areaHeight }) as DOMRect;
    });

  beforeEach(async () => {
    calls.length = 0;
    proto.scrollIntoView = function (this: Element, options: ScrollIntoViewOptions) { calls.push({ el: this, options }); };
    vi.stubGlobal('innerHeight', SCREEN);
    f = TestBed.createComponent(Host);
    el = f.nativeElement;
    outside = document.createElement('input');
    document.body.append(el, outside);
    await f.whenStable();
  });
  afterEach(() => {
    proto.scrollIntoView = oldScroll;
    outside.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('focuses the result, which is not a Tab stop, and brings it into view', async () => {
    await finish();
    expect(document.activeElement).toBe(area());
    expect(area().tabIndex).toBe(-1);
    expect(calls).toEqual([{ el: area(), options: { block: 'nearest', inline: 'nearest', behavior: 'smooth' } }]);
  });

  it('does not animate when the person asked for reduced motion', async () => {
    motion(true);
    await finish();
    expect(calls[0].options.behavior).toBe('instant');
  });

  it('shows the start of a result taller than the screen when the download is still in it', async () => {
    sizes(SCREEN * 2, 300);
    await finish();
    expect(calls).toMatchObject([{ el: area(), options: { block: 'start' } }]);
  });

  it('shows the download of a tall result when it would stay below the screen', async () => {
    sizes(SCREEN * 2, SCREEN * 2 - 20);
    await finish();
    expect(calls).toMatchObject([{ el: el.querySelector('a'), options: { block: 'nearest' } }]);
    expect(document.activeElement).toBe(area());
  });

  it('works when a field of the tool still has the focus, as on a phone after a tap on the button', async () => {
    el.querySelector<HTMLElement>('#width')!.focus();
    await finish();
    expect(document.activeElement).toBe(area());
  });

  it('leaves a person alone who types somewhere else', async () => {
    outside.focus();
    await finish();
    expect([document.activeElement, calls]).toEqual([outside, []]);
  });

  const said = () => el.querySelector('[role=status]')!.textContent;

  it.each([['keydown', { key: 'a' }], ['keydown', { key: 'Tab' }], ['wheel', {}], ['touchstart', {}], ['pointerdown', {}]])('only announces the result after a %s (%o) during the job', async (type, init) => {
    f.componentInstance.view.start();
    el.querySelector('#width')!.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));
    await finish();
    expect([document.activeElement, calls, said()]).toEqual([document.body, [], 'Result: 3 pages']);
    f.componentInstance.view.start();
    expect(said()).toBe('');
    await finish();
    expect([document.activeElement, calls.length, said()]).toEqual([area(), 1, '']);
  });

  it('does not count what started the action, a held key or a modifier', async () => {
    const go = el.querySelector<HTMLElement>('#go')!;
    go.addEventListener('click', () => f.componentInstance.view.start());
    go.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    go.click();
    go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    go.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', bubbles: true }));
    await finish();
    expect(document.activeElement).toBe(area());
  });

  it('does not scroll to an error after the person went on', async () => {
    f.componentInstance.view.start();
    window.dispatchEvent(new Event('wheel'));
    f.componentInstance.error.set(true);
    f.componentInstance.view.error();
    await f.whenStable();
    expect(calls).toEqual([]);
  });

  it('forgets what happened during an action that was stopped', async () => {
    f.componentInstance.view.start();
    window.dispatchEvent(new Event('pointerdown'));
    f.componentInstance.view.cancel();
    window.dispatchEvent(new Event('pointerdown'));
    await finish();
    expect(document.activeElement).toBe(area());
  });

  it('leaves the focus on a button outside the tool, but not on the page around it', async () => {
    const main = document.createElement('main');
    main.tabIndex = -1;
    document.body.append(main);
    main.append(el);
    const nav = document.createElement('button');
    document.body.append(nav);
    nav.focus();
    await finish();
    expect([document.activeElement, said()]).toEqual([nav, 'Result: 3 pages']);
    main.focus();
    await finish();
    expect(document.activeElement).toBe(area());
    nav.remove();
    document.body.append(el);
    main.remove();
  });

  it('can announce a result nobody asked for', async () => {
    f.componentInstance.result.set(true);
    f.componentInstance.view.announce();
    await f.whenStable();
    expect([document.activeElement, calls, said()]).toEqual([document.body, [], 'Result: 3 pages']);
  });

  it('leaves an open dialog alone', async () => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    await finish();
    dialog.remove();
    expect([document.activeElement, calls]).toEqual([document.body, []]);
  });

  it('can bring the result into view without moving the focus', async () => {
    const go = el.querySelector<HTMLElement>('#go')!;
    go.focus();
    f.componentInstance.result.set(true);
    f.componentInstance.view.scroll();
    await f.whenStable();
    expect([document.activeElement, calls.length]).toEqual([go, 1]);
  });

  it('brings an error into view and keeps the focus', async () => {
    const go = el.querySelector<HTMLElement>('#go')!;
    go.focus();
    f.componentInstance.error.set(true);
    f.componentInstance.view.error();
    await f.whenStable();
    expect(calls).toMatchObject([{ el: el.querySelector('[role=alert]'), options: { block: 'nearest' } }]);
    expect(document.activeElement).toBe(go);
  });

  it('does nothing when the result is gone again, or the page is', async () => {
    f.componentInstance.view.show();
    await f.whenStable();
    f.destroy();
    expect(() => f.componentInstance.view.show()).not.toThrow();
    expect(calls).toEqual([]);
  });

  it('follows the result while a preview finds its size, until the person does something', async () => {
    let resized = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb; } observe() {} disconnect = disconnect; });
    await finish();
    resized(); // the first report has the size it started with
    expect(calls).toHaveLength(1);
    Object.defineProperty(area(), 'offsetHeight', { value: 500 });
    resized();
    expect(calls).toHaveLength(2);
    window.dispatchEvent(new Event('wheel'));
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
