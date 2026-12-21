/** Undo for brush strokes. Pure. Each stroke is stored as the pixels it changed (index and old value), so a long session stays small. */
interface Diff { index: Uint32Array; before: Int16Array }

export class StrokeHistory {
  private readonly stack: Diff[] = [];
  private snapshot: Int16Array | null = null;

  /** Most strokes that can be undone one by one; older ones are folded into the picture for good. */
  constructor(private readonly limit = 100) {}

  get count(): number { return this.stack.length; }
  get open(): boolean { return this.snapshot !== null; }

  /** Call before the first mark of a stroke. */
  begin(edit: Int16Array): void { this.snapshot = edit.slice(); }

  /** Call when the stroke is over. Returns true when it changed anything (and can now be undone). */
  end(edit: Int16Array): boolean {
    const before = this.snapshot;
    this.snapshot = null;
    if (!before) return false;
    const index: number[] = [];
    for (let i = 0; i < edit.length; i++) if (edit[i] !== before[i]) index.push(i);
    if (index.length === 0) return false;
    this.stack.push({ index: Uint32Array.from(index), before: Int16Array.from(index, (i) => before[i]) });
    if (this.stack.length > this.limit) this.stack.shift();
    return true;
  }

  /** Puts the last stroke back to what it was. Returns false when there is nothing to undo. */
  undo(edit: Int16Array): boolean {
    const d = this.stack.pop();
    if (!d) return false;
    for (let k = 0; k < d.index.length; k++) edit[d.index[k]] = d.before[k];
    return true;
  }

  clear(): void { this.stack.length = 0; this.snapshot = null; }
}
