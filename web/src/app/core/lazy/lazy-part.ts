import { DestroyRef, PendingTasks, Signal, Type, ViewContainerRef, afterNextRender, inject, signal } from '@angular/core';

/** A part that is there faster than this needs no "Opening…". */
const SLOW_MS = 300;

/** A piece of the shell that is not part of the first download. */
export interface LazyPart<T> {
  /** The piece, when it is there. */
  readonly now: T | null;
  /** Someone has been waiting for it for a moment: say "Opening…". */
  readonly slow: Signal<boolean>;
  /** Loads it now. Null when that did not work; the next call tries again. */
  get(): Promise<T | null>;
}

/**
 * Puts a component into `slot` as soon as the browser has nothing else to do after the first render, so it is nearly always there before
 * someone needs it, also when the connection goes away later. Call it in a constructor or field.
 */
export function lazyPart<T>(type: () => Promise<Type<T>>, slot: Signal<ViewContainerRef>): LazyPart<T> {
  let now: T | null = null;
  let loading: Promise<T | null> | null = null;
  let gone = false;
  const slow = signal(false);
  const get = async () => {
    const timer = setTimeout(() => slow.set(true), SLOW_MS);
    const part = await start();
    clearTimeout(timer);
    slow.set(false);
    return part;
  };
  const start = () => (loading ??= type().then((c) => {
    if (gone) return null;
    const ref = slot().createComponent(c);
    ref.changeDetectorRef.detectChanges(); // its dialog can be opened right away
    return (now = ref.instance);
  }).catch(() => { loading = null; return null; }));
  const settled = inject(PendingTasks).add();
  inject(DestroyRef).onDestroy(() => { gone = true; settled(); });
  const load = () => void start().finally(settled);
  // Safari has no requestIdleCallback.
  afterNextRender(() => { if (typeof requestIdleCallback === 'function') requestIdleCallback(load, { timeout: 2000 }); else setTimeout(load); });
  return { get now() { return now; }, slow, get };
}
