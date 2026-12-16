import { Rotation } from './pdf-job';

/** One page card in the Arrange view. `index` is the 0-based page of the original file. */
export interface PageItem {
  index: number;
  /** Extra clockwise rotation on top of what the page already has. */
  rotate: Rotation;
  removed: boolean;
}

export function initialPlan(pageCount: number): PageItem[] {
  return Array.from({ length: pageCount }, (_, index) => ({ index, rotate: 0, removed: false }));
}

const norm = (deg: number): Rotation => ((((deg % 360) + 360) % 360) as Rotation);

export function rotateItem(plan: readonly PageItem[], at: number, delta: 90 | -90): PageItem[] {
  return plan.map((p, i) => (i === at ? { ...p, rotate: norm(p.rotate + delta) } : p));
}

export function toggleRemoved(plan: readonly PageItem[], at: number): PageItem[] {
  return plan.map((p, i) => (i === at ? { ...p, removed: !p.removed } : p));
}

/** Moves the card at `from` so that it ends up at position `to` (both 0-based, clamped). */
export function moveItem(plan: readonly PageItem[], from: number, to: number): PageItem[] {
  if (from < 0 || from >= plan.length) return [...plan];
  const target = Math.max(0, Math.min(plan.length - 1, to));
  if (target === from) return [...plan];
  const list = [...plan];
  const [item] = list.splice(from, 1);
  list.splice(target, 0, item);
  return list;
}

/** What will be saved: the cards that are not removed, in order. */
export function keptPages(plan: readonly PageItem[]): { index: number; rotate: Rotation }[] {
  return plan.filter((p) => !p.removed).map((p) => ({ index: p.index, rotate: p.rotate }));
}

/** Whether saving would give something different from the original file. */
export function isChanged(plan: readonly PageItem[]): boolean {
  return plan.some((p, i) => p.removed || p.rotate !== 0 || p.index !== i);
}
