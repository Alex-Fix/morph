import { DestroyRef, inject, signal } from '@angular/core';

/** The answer of a check that a newer choice replaced, or that was cancelled. */
export const OVERTAKEN = Symbol('overtaken');

/**
 * Tries out a file before it takes the place of the open one. Only the newest check counts: an older one that ends later is
 * dropped. Create it in a field initializer, so that leaving the page cancels it.
 */
export class FileCheck {
  /** True while a file is being tried out. */
  readonly running = signal(false);
  private latest = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  cancel(): void {
    this.latest++;
    this.running.set(false);
  }

  /** `release` gets the value of a check that no longer counts, for example to close a decoded picture. */
  async check<T>(work: () => Promise<T>, release?: (value: T) => void): Promise<T | typeof OVERTAKEN> {
    const run = ++this.latest;
    this.running.set(true);
    try {
      const value = await work();
      if (run === this.latest) return value;
      release?.(value);
      return OVERTAKEN;
    } catch (e) {
      if (run === this.latest) throw e;
      return OVERTAKEN;
    } finally {
      if (run === this.latest) this.running.set(false);
    }
  }
}
