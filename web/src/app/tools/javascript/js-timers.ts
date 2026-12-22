/** Longest delay a browser accepts; anything above it (or not a number) counts as 0, as in browsers. */
const MAX_DELAY = 2_147_483_647;

interface Timer { id: number; at: number; seq: number; interval: number }

/**
 * The timers of one run (setTimeout and setInterval), with the clock handed in so a test can drive it. The engine asks
 * for the next due timer, waits in real time, and fires it. Order: earliest time first, then the order they were set.
 */
export class TimerQueue {
  private readonly timers = new Map<number, Timer>();
  private seq = 0;

  constructor(private readonly max: number, private readonly minInterval: number) {}

  get size(): number {
    return this.timers.size;
  }

  /** The delay as a browser reads it: a whole, non-negative number of milliseconds. */
  static delay(raw: number): number {
    if (!Number.isFinite(raw) || raw < 0 || raw > MAX_DELAY) return 0;
    return Math.floor(raw);
  }

  /** Adds a timer. Returns false when the cap is reached (the caller throws a RangeError in the code). */
  add(id: number, delay: number, repeat: boolean, now: number): boolean {
    if (this.timers.has(id)) this.timers.delete(id);
    if (this.timers.size >= this.max) return false;
    const d = TimerQueue.delay(delay);
    const interval = repeat ? Math.max(this.minInterval, d) : 0;
    this.timers.set(id, { id, at: now + (repeat ? interval : d), seq: this.seq++, interval });
    return true;
  }

  clear(id: number): void {
    this.timers.delete(id);
  }

  /** The time of the earliest timer, or null when none is left. */
  nextAt(): number | null {
    const t = this.earliest();
    return t ? t.at : null;
  }

  /**
   * The id of the earliest timer when it is due at `now`, or null. A timeout is removed; an interval is set again
   * `interval` ms from now (it never fires twice for one wait, however late it is).
   */
  takeDue(now: number): number | null {
    const t = this.earliest();
    if (!t || t.at > now) return null;
    if (t.interval > 0) {
      t.at = now + t.interval;
      t.seq = this.seq++;
    } else this.timers.delete(t.id);
    return t.id;
  }

  private earliest(): Timer | null {
    let best: Timer | null = null;
    for (const t of this.timers.values()) if (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq)) best = t;
    return best;
  }
}
