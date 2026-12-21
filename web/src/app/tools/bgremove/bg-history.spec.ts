import { describe, expect, it } from 'vitest';
import { StrokeHistory } from './bg-history';

function stroke(h: StrokeHistory, edit: Int16Array, changes: [number, number][]) {
  h.begin(edit);
  for (const [i, v] of changes) edit[i] = v;
  return h.end(edit);
}

describe('StrokeHistory', () => {
  it('undoes strokes one at a time, newest first', () => {
    const edit = new Int16Array(6);
    const h = new StrokeHistory();
    expect(stroke(h, edit, [[0, 255], [1, 255]])).toBe(true);
    expect(stroke(h, edit, [[1, -255], [2, -255]])).toBe(true);
    expect(h.count).toBe(2);
    expect(h.undo(edit)).toBe(true);
    expect(Array.from(edit)).toEqual([255, 255, 0, 0, 0, 0]);
    expect(h.undo(edit)).toBe(true);
    expect(Array.from(edit)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(h.undo(edit)).toBe(false);
  });
  it('ignores a stroke that changed nothing', () => {
    const edit = new Int16Array(3);
    const h = new StrokeHistory();
    expect(stroke(h, edit, [])).toBe(false);
    expect(h.count).toBe(0);
    expect(h.end(edit)).toBe(false);
  });
  it('forgets the oldest stroke past the limit and clears on request', () => {
    const edit = new Int16Array(5);
    const h = new StrokeHistory(2);
    for (let i = 0; i < 3; i++) stroke(h, edit, [[i, 255]]);
    expect(h.count).toBe(2);
    h.undo(edit); h.undo(edit);
    expect(Array.from(edit)).toEqual([255, 0, 0, 0, 0]);
    stroke(h, edit, [[4, 255]]);
    h.clear();
    expect(h.count).toBe(0);
  });
});
