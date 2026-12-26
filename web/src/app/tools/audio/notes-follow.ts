/** After this long without a scroll, someone who has the playing bar in view again is taken to follow it. */
const REST_MS = 3000;
/** A glide that did not say it ended is over by then. */
const GLIDE_MS = 1500;

/**
 * Whether a view keeps the bar that plays in sight. It does, until the person scrolls to look for something else, and again when they come back to the
 * bar that plays or choose a place.
 */
export class Follow {
  private before: number | null = null;
  private browsing = false;
  private browsed = 0;
  /** Where the view was scrolled to from here; -1 after a scroll of the person. */
  private own = -1;
  private gliding = 0;

  /** The bar that plays now. Returns whether the view may move to it. */
  at(bar: number | null, seen: (bar: number) => boolean): boolean {
    const before = this.before;
    this.before = bar;
    if (bar === null) return false;
    if (before === null || (performance.now() - this.browsed > REST_MS && (seen(bar) || seen(before)))) this.browsing = false;
    return !this.browsing;
  }

  /** The person looks for something else, so the view stays. */
  get off(): boolean { return this.browsing; }
  /** The person chose a place or started to play. */
  again(): void { this.browsing = false; }
  /** The person looks for something else. */
  browse(): void { this.browsing = true; this.browsed = performance.now(); this.gliding = 0; }

  /** The view scrolls to `to` from here, at once or in a glide. */
  moved(to: number, glide = false): void { this.own = to; this.gliding = glide ? performance.now() + GLIDE_MS : 0; }
  /** Every scroll that did not come from here is the person's: a finger, a wheel, the scroll bar or the focus. */
  scrolled(to: number): void {
    if (Math.abs(to - this.own) <= 1) { this.gliding = 0; return; }
    if (performance.now() < this.gliding) return;
    this.own = -1;
    this.browse();
  }
}
