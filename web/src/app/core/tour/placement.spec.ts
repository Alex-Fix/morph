import { describe, expect, it } from 'vitest';
import { placeCard } from './placement';

const view = { width: 1000, height: 700 };
const card = { width: 300, height: 150 };

describe('placeCard', () => {
  it('goes below the target and is centred on it', () => {
    expect(placeCard({ top: 100, left: 400, width: 200, height: 40 }, card, view)).toEqual({ top: 152, left: 350 });
  });
  it('goes above when there is no room below', () => {
    expect(placeCard({ top: 600, left: 400, width: 200, height: 40 }, card, view).top).toBe(600 - 12 - 150);
  });
  it('stays inside the screen at the edges', () => {
    expect(placeCard({ top: 100, left: 0, width: 20, height: 20 }, card, view).left).toBe(12);
    expect(placeCard({ top: 100, left: 990, width: 10, height: 20 }, card, view).left).toBe(1000 - 300 - 12);
  });
  it('is centred when there is no target', () => {
    expect(placeCard(null, card, view)).toEqual({ top: 275, left: 350 });
  });
  it('overlaps the target only when it is too tall to fit above or below', () => {
    const r = placeCard({ top: 20, left: 400, width: 200, height: 660 }, card, view);
    expect(r.top).toBeGreaterThanOrEqual(12);
    expect(r.top + 150).toBeLessThanOrEqual(688);
  });
});
