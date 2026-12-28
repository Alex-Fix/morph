import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Intake } from '../handoff/intake';

/**
 * Watches for files and text that are given to a tool directly; what is handed over inside Morph marks `Intake` by itself.
 * Changing the language loads the page again and would lose them, so the language offer stays away from then on (it can come back
 * on the next visit). Called at the start, before the bar has loaded. Needs an injection context.
 */
export function watchIntake(): void {
  const doc = inject(DOCUMENT);
  const { used } = inject(Intake);
  const take = (e: Event) => {
    const from = e.type === 'drop' ? (e as DragEvent).dataTransfer : (e.target as HTMLInputElement);
    if (e.type === 'paste' || from?.files?.length) used.set(true);
  };
  const names = ['drop', 'change', 'paste'];
  // Capturing, because a tool may keep the event to itself.
  for (const n of names) doc.addEventListener(n, take, true);
  const visits = inject(Router).events.subscribe((e) => { if (e instanceof NavigationEnd && /^\/open(?:[?#]|$)/.test(e.urlAfterRedirects)) used.set(true); });
  inject(DestroyRef).onDestroy(() => { visits.unsubscribe(); for (const n of names) doc.removeEventListener(n, take, true); });
}
