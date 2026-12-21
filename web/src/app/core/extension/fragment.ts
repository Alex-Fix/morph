import { Fragment, parseFragment, withoutFragment } from './extension-protocol';

let captured: Fragment | null = null;

/**
 * The one-time id must not stay in the address bar or the history: read `#x=<id>` and remove the fragment at once.
 * Called from main.ts before the app starts, so the id is gone before any page code runs; the Open page then takes it from here.
 */
export function captureFragment(win: Pick<Window, 'location' | 'history'>): Fragment | null {
  const f = parseFragment(win.location.hash);
  if (!f) return null;
  captured = f;
  try { win.history.replaceState(win.history.state, '', withoutFragment(win.location)); } catch { /* the address cannot be changed here */ }
  return f;
}

/** The id captured at startup, once. */
export function takeCapturedFragment(): Fragment | null {
  const f = captured;
  captured = null;
  return f;
}
