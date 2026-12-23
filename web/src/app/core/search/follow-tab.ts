import { DestroyRef, inject, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { Tab, TabTool, tabList } from './tabs';

/**
 * Opens the tab a job link asks for (`/pdf?do=sign`) and takes `do` out of the address again, without a new history entry.
 * The value is untrusted: it is only compared with the tool's fixed tab names, and anything else is ignored. It follows later
 * address changes too, because the page is reused when someone is already on the tool. Call it last in the page's constructor.
 */
export function followTab<T extends TabTool>(tool: T, open: (tab: Tab<T>) => void): void {
  const route = inject(ActivatedRoute, { optional: true });
  const router = inject(Router);
  const destroyRef = inject(DestroyRef);
  if (!route) return;
  // Through the router, not history.replaceState: otherwise it would ignore a second click on the same link.
  const clean = () => {
    if (route.snapshot.queryParamMap.has('do')) void router.navigate([], { relativeTo: route, queryParams: { do: null }, queryParamsHandling: 'merge', preserveFragment: true, replaceUrl: true });
  };
  route.queryParamMap.pipe(takeUntilDestroyed(destroyRef)).subscribe((q) => {
    if (!q.has('do')) return;
    const values = q.getAll('do');
    const tab = values.length === 1 ? tabList(tool).find((t) => t.id === values[0]) : undefined;
    if (tab) open(tab.id);
    // The page is made and told about new values while the navigation still runs; the clean-up is a navigation of its own.
    if (untracked(router.currentNavigation)) {
      router.events.pipe(filter((e) => e instanceof NavigationEnd), take(1), takeUntilDestroyed(destroyRef)).subscribe(() => queueMicrotask(() => { if (!destroyRef.destroyed) clean(); }));
    } else {
      clean();
    }
  });
}
