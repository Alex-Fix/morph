import { Fragment, hasBrokenId, parseFragment, withoutFragment } from './extension-protocol';

let captured: Fragment | null = null;
let broken = false;

/**
 * The one-time id must not stay in the address bar or the history: read `#x=<id>` and remove the fragment at once.
 * Called from main.ts before the app starts, so the id is gone before any page code runs; the Open page then takes it from here.
 */
export function captureFragment(win: Pick<Window, 'location' | 'history'>): Fragment | null {
  const f = parseFragment(win.location.hash);
  if (!f && !hasBrokenId(win.location.hash)) return null;
  captured = f;
  broken = !f;
  try { win.history.replaceState(win.history.state, '', withoutFragment(win.location)); } catch { /* the address cannot be changed here */ }
  return f;
}

/** Whether the address captured at startup had an id that no extension can have made (cut off or mistyped). Once. */
export function takeBrokenFragment(): boolean {
  const b = broken;
  broken = false;
  return b;
}

/** The id captured at startup, once. */
export function takeCapturedFragment(): Fragment | null {
  const f = captured;
  captured = null;
  return f;
}
