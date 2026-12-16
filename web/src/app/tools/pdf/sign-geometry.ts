/** Where a signature goes on a page, and how that turns into PDF drawing numbers. Pure code, no Angular and no DOM. */

export type Turn = 0 | 90 | 180 | 270;

/** A rectangle on the page as it is shown, in fractions (0 to 1) of the shown width and height, measured from the top left. */
export interface ShownRect { x: number; y: number; w: number; h: number }

export interface Placement {
  x: number;
  y: number;
  /** Width as a fraction of the shown page width. The height follows from the picture's shape. */
  w: number;
  /** 0-based page of the original file. */
  page: number;
}

/** What pdf-lib needs to draw the picture: its lower-left corner in the page's own coordinates, size, and the turn that keeps it upright. */
export interface DrawBox { x: number; y: number; width: number; height: number; rotate: Turn }

export const MIN_SIZE = 0.03;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keeps a rectangle inside the page and no smaller than MIN_SIZE. */
export function fitRect(r: ShownRect): ShownRect {
  const w = clamp(r.w, MIN_SIZE, 1);
  const h = clamp(r.h, MIN_SIZE, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}

/** Normalises any angle a PDF may carry to a quarter turn (0, 90, 180, 270). */
export function turnOf(angle: number): Turn {
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as Turn;
}

/**
 * Maps a rectangle drawn on the shown page to the page's own coordinates.
 * `width` and `height` are the page's unrotated size (crop box), `turn` is the clockwise rotation the viewer applies.
 */
export function drawBox(r: ShownRect, width: number, height: number, turn: Turn): DrawBox {
  const sideways = turn === 90 || turn === 270;
  const shownW = sideways ? height : width;
  const shownH = sideways ? width : height;
  // lower-left corner of the picture as shown, in shown units from the top left
  const px = r.x * shownW;
  const py = (r.y + r.h) * shownH;
  let x: number;
  let y: number;
  switch (turn) {
    case 0: x = px; y = height - py; break;
    case 90: x = py; y = px; break;
    case 180: x = width - px; y = py; break;
    default: x = width - py; y = height - px; break;
  }
  return { x, y, width: r.w * shownW, height: r.h * shownH, rotate: turn };
}

/** The shown aspect (width / height) of a page of this unrotated size and turn. */
export function shownAspectOf(width: number, height: number, turn: Turn): number {
  return turn === 90 || turn === 270 ? height / width : width / height;
}

/**
 * The rectangle a placement takes on a page. A placement keeps only its top-left corner and its width (a fraction of the shown width);
 * the height follows from the picture's own shape, so the signature is never stretched, whatever shape the page has.
 * `aspect` is the picture's width / height, `shownAspect` the shown page's width / height.
 */
export function rectFor(p: { x: number; y: number; w: number }, aspect: number, shownAspect: number): ShownRect {
  const a = Math.max(0.05, aspect);
  let w = clamp(Number.isFinite(p.w) ? p.w : 0.28, MIN_SIZE, 1);
  let h = (w * shownAspect) / a;
  if (h > 1) { h = 1; w = (h * a) / shownAspect; }
  const x = clamp(Number.isFinite(p.x) ? p.x : 0, 0, 1 - w);
  const y = clamp(Number.isFinite(p.y) ? p.y : 0, 0, 1 - h);
  return { x, y, w, h };
}
