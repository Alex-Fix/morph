import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/**
 * Where a tool says "this is my result", so the banner can offer "Put result back" for text that came from a field in the page.
 * Only the tool that currently shows the content is asked; it is forgotten when that tool is left. The text is read only when the
 * person clicks, and goes nowhere else.
 */
@Injectable({ providedIn: 'root' })
export class ResultOffer {
  private readonly offers = signal<ReadonlyMap<string, () => string>>(new Map());

  /** Call from a tool's constructor. `result` returns the current result, or '' when there is none (an error, nothing typed yet). */
  offer(tool: string, result: () => string): void {
    this.offers.update((m) => new Map(m).set(tool, result));
    inject(DestroyRef).onDestroy(() => this.offers.update((m) => {
      if (m.get(tool) !== result) return m;
      const next = new Map(m);
      next.delete(tool);
      return next;
    }));
  }

  /** The offered result function of a tool, or undefined when the tool offers none. Reactive. */
  resultOf(tool: string): (() => string) | undefined {
    return this.offers().get(tool);
  }
}
