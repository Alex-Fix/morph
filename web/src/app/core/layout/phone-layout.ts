import { DOCUMENT } from '@angular/common';
import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** The same rule as the phone top bar in app.scss: narrow windows, and phones held sideways. */
export const PHONE_QUERY = '(max-width: 720px), (max-height: 480px) and (pointer: coarse)';

/** True while the phone layout is used. For a different element order, so reading and Tab order match the screen (CSS `order` would not). */
export function phoneLayout(): Signal<boolean> {
  const query = inject(DOCUMENT).defaultView?.matchMedia?.(PHONE_QUERY);
  const phone = signal(!!query?.matches);
  if (query) {
    const update = () => phone.set(query.matches);
    query.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
  }
  return phone.asReadonly();
}
