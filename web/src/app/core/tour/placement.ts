export interface Box { top: number; left: number; width: number; height: number }

/**
 * Where to put the tour card so it sits next to the highlighted element and stays fully on screen:
 * below it when there is room, otherwise above, otherwise centred over it. With no target the card is centred.
 */
export function placeCard(target: Box | null, card: { width: number; height: number }, view: { width: number; height: number }, gap = 12, margin = 12): { top: number; left: number } {
  const clampX = (x: number) => Math.max(margin, Math.min(x, view.width - card.width - margin));
  const clampY = (y: number) => Math.max(margin, Math.min(y, view.height - card.height - margin));
  if (!target) return { top: clampY((view.height - card.height) / 2), left: clampX((view.width - card.width) / 2) };
  const left = clampX(target.left + target.width / 2 - card.width / 2);
  const below = target.top + target.height + gap;
  if (below + card.height <= view.height - margin) return { top: below, left };
  const above = target.top - gap - card.height;
  if (above >= margin) return { top: above, left };
  return { top: clampY(target.top + target.height / 2 - card.height / 2), left };
}
