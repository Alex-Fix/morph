import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, Injector, Signal, afterNextRender, inject, signal } from '@angular/core';

/** How long the page keeps the result in view while a preview (a video, a picture) finds its size. */
const SETTLE_MS = 2000;
const USER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
/** What a person wants from a result: the download, or else its main button. */
const ACTION = 'a[download], .btn.primary';
/** Pressed for a shortcut or to silence a screen reader, so they do not mean that the person went on to something else. */
const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta'];

/**
 * Marks the element that holds what the main action made. It can take focus from code, but is not a Tab stop. Give it a name
 * (a label on a section or a group) and point `aria-describedby` at the line that sums it up (size, pages): a screen reader reads
 * both when the focus arrives, and `resultView` announces both when the focus stays. Margins: `[data-result-area]` in styles.scss.
 */
@Directive({ selector: '[appResultArea]', host: { tabindex: '-1', 'data-result-area': '' } })
export class ResultArea {
  readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
}

export interface ResultView {
  /**
   * The main action starts. If the person does something from here on (types, tabs, scrolls, presses), its outcome neither
   * scrolls nor takes the focus. The press that called this is over by now, so it does not count.
   */
  start(): void;
  /** The action was stopped and has no outcome. */
  cancel(): void;
  /** After the main action: brings the result into view and moves the focus to it. Announces it when the person went on. */
  show(): void;
  /** Only announces the result, when the person did not press the button (a file that came with the page, a shortcut). */
  announce(): void;
  /** Only brings the result into view, for a tool where the focus belongs on its button (Run) and that has its own status line. */
  scroll(): void;
  /** After a failure: brings the error message into view when it is off screen. The focus stays where it is. */
  error(): void;
}

/**
 * Shows the outcome of an explicit main action (Merge, Resize, Convert). Call it in a field initializer, with the page's
 * `viewChild(ResultArea)` (nothing for a page that only shows errors this way), call `start()` when the action starts and `show()` or `error()` when it is done. Never call it for a result that follows typing or a setting.
 */
export function resultView(area: Signal<ResultArea | undefined> = signal(undefined)): ResultView {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const doc = inject(DOCUMENT);
  const injector = inject(Injector);
  let destroyed = false;
  let acted = false;
  let stopWatching = () => {};
  let stopSettling = () => {};
  inject(DestroyRef).onDestroy(() => { destroyed = true; stopWatching(); stopSettling(); });

  const later = (fn: () => void) => { if (!destroyed) afterNextRender(fn, { injector }); };

  // Always in the page, because a screen reader only watches a live region that was there before its text.
  const status = doc.createElement('div');
  status.setAttribute('role', 'status');
  status.setAttribute('data-result-status', '');
  later(() => host.append(status));

  const watch = () => {
    const win = doc.defaultView;
    stopWatching();
    if (!win) return;
    const note = (ev: Event) => {
      const { key, repeat } = ev as KeyboardEvent;
      if (repeat || MODIFIERS.includes(key)) return;
      acted = true;
    };
    for (const type of USER_MOVES) win.addEventListener(type, note, { capture: true, passive: true });
    stopWatching = () => { for (const type of USER_MOVES) win.removeEventListener(type, note, true); };
  };

  /** Ends the watch. True when the person went on to something else, in this tool or outside it, while the job ran. */
  const finish = () => {
    const active = doc.activeElement;
    // An element around the tool (`main`, `body`) has the focus when nothing in it was focused.
    const outside = !!active && active !== doc.body && !host.contains(active) && !active.contains(host);
    const away = acted || outside || !!doc.querySelector('dialog[open]');
    acted = false;
    stopWatching();
    return away;
  };

  const present = (mode: 'focus' | 'scroll' | 'announce') => later(() => {
    const away = finish();
    const el = area()?.el;
    if (!el) return;
    if (away || mode === 'announce') {
      if (mode !== 'scroll') status.textContent = describe(el);
      return;
    }
    if (mode === 'focus') el.focus({ preventScroll: true });
    bringIntoView(el);
    stopSettling();
    stopSettling = keepInView(el);
  });

  return {
    start: () => { if (destroyed) return; acted = false; status.textContent = ''; stopSettling(); watch(); },
    cancel: () => void finish(),
    show: () => present('focus'),
    announce: () => present('announce'),
    scroll: () => present('scroll'),
    error: () => later(() => {
      const away = finish();
      const el = host.querySelector<HTMLElement>('[role="alert"], [data-result-error]');
      if (el && !away) scrollTo(el, 'nearest');
    }),
  };
}

/** The name and the description of the result, as a screen reader reads them when the focus arrives. */
function describe(el: HTMLElement): string {
  const textOf = (attribute: string) => (el.getAttribute(attribute) ?? '').split(/\s+/).filter(Boolean)
    .map((id) => el.ownerDocument.getElementById(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '').filter(Boolean).join('. ');
  return [el.getAttribute('aria-label') ?? textOf('aria-labelledby'), textOf('aria-describedby')].filter(Boolean).join(': ');
}

/** Smooth, unless the person asked for reduced motion. */
export function scrollTo(el: HTMLElement, block: ScrollLogicalPosition): void {
  const reduced = el.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // "nearest" does nothing when the element is already in view.
  el.scrollIntoView?.({ block, inline: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
}

/** All of the result when it fits. Otherwise its start, unless that would leave the download below the screen. */
function bringIntoView(el: HTMLElement): void {
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  const style = win.getComputedStyle(el);
  const room = win.innerHeight - (parseFloat(style.scrollMarginTop) || 0) - (parseFloat(style.scrollMarginBottom) || 0);
  const box = el.getBoundingClientRect();
  if (box.height <= room) return scrollTo(el, 'nearest');
  const action = el.querySelector<HTMLElement>(ACTION);
  if (action && action.getBoundingClientRect().bottom - box.top > room) scrollTo(action, 'nearest');
  else scrollTo(el, 'start');
}

/** A preview gets its size after it loads and would push the download out again. Ends at once when the person does anything. */
function keepInView(el: HTMLElement): () => void {
  const win = el.ownerDocument.defaultView;
  if (!win || typeof ResizeObserver === 'undefined') return () => {};
  const body = el.ownerDocument.body;
  const measure = () => `${body.scrollHeight} ${el.offsetHeight}`;
  let size = measure();
  const observer = new ResizeObserver(() => {
    const now = measure();
    if (now === size) return;
    size = now;
    if (el.isConnected) bringIntoView(el);
  });
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const type of USER_MOVES) win.removeEventListener(type, stop, true);
  };
  const timer = setTimeout(stop, SETTLE_MS);
  for (const type of USER_MOVES) win.addEventListener(type, stop, { capture: true, passive: true });
  observer.observe(el);
  observer.observe(body); // a picture above the result moves it too
  return stop;
}
