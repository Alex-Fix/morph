import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, Injector, Signal, afterNextRender, inject } from '@angular/core';

/** How long the page keeps the result in view while a preview (a video, a picture) finds its size. */
const SETTLE_MS = 2000;
const USER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
/** What a person wants from a result: the download, or else its main button. */
const ACTION = 'a[download], .btn.primary';
const TEXT_FIELD = 'textarea, select, [contenteditable="true"], input:not([type="file"], [type="checkbox"], [type="radio"], [type="range"], [type="button"])';

/**
 * Marks the element that holds what the main action made. It can take focus from code, but is not a Tab stop. Give it a name
 * (a label on a section or a group), which a screen reader reads when the focus arrives. Margins: `[data-result-area]` in styles.scss.
 */
@Directive({ selector: '[appResultArea]', host: { tabindex: '-1', 'data-result-area': '' } })
export class ResultArea {
  readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
}

export interface ResultView {
  /** After the main action: brings the result into view and moves the focus to it. */
  show(): void;
  /** Only brings the result into view, for a tool where the focus belongs on its button (Run). */
  scroll(): void;
  /** After a failure: brings the error message into view when it is off screen. The focus stays where it is. */
  error(): void;
}

/**
 * Shows the outcome of an explicit main action (Merge, Resize, Convert). Call it in a field initializer, with the page's
 * `viewChild(ResultArea)`, and call `show()` when the action is done. Never call it for a result that follows typing or a setting.
 */
export function resultView(area: Signal<ResultArea | undefined>): ResultView {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const doc = inject(DOCUMENT);
  const injector = inject(Injector);
  let destroyed = false;
  let stopSettling = () => {};
  inject(DestroyRef).onDestroy(() => { destroyed = true; stopSettling(); });

  const later = (fn: () => void) => { if (!destroyed) afterNextRender(fn, { injector }); };

  /** True when the person went on to something outside this tool (search, a dialog) while the job ran. */
  const elsewhere = () => {
    const active = doc.activeElement;
    return !!doc.querySelector('dialog[open]') || (!!active && !host.contains(active) && active.matches(TEXT_FIELD));
  };

  const present = (focus: boolean) => later(() => {
    const el = area()?.el;
    if (!el || elsewhere()) return;
    if (focus) el.focus({ preventScroll: true });
    bringIntoView(el);
    stopSettling();
    stopSettling = keepInView(el);
  });

  return {
    show: () => present(true),
    scroll: () => present(false),
    error: () => later(() => {
      const el = host.querySelector<HTMLElement>('[role="alert"], [data-result-error]');
      if (el && !elsewhere()) scrollTo(el, 'nearest');
    }),
  };
}

function scrollTo(el: HTMLElement, block: ScrollLogicalPosition): void {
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
