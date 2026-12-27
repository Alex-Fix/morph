import { Router } from '@angular/router';
import { toolIdFromUrl } from '../tools/tool-prefs';

/**
 * Whether the navigation that runs now is only the way out and in again of `enterTool`: the person does not go anywhere, but the
 * tool gets something new. With `by`: only when that is who started it. The mark is on the navigation, so it ends with it.
 */
export function isReentry(router: Router, by?: object): boolean {
  const extras = router.currentNavigation()?.extras;
  return !!extras?.skipLocationChange && (by === undefined || extras.info === by);
}

/**
 * Opens a tool's page so that it starts with what was just handed over. A page takes that only when it is made, so when the
 * tool is already open it is left and entered again, without a new history entry. A page with unsaved changes asks first.
 * `by` marks who starts it, see `isReentry`.
 * Gives false when the tool did not open: the person stayed, or picked another page meanwhile.
 */
export function enterTool(router: Router, tool: string, replace = false, by?: object): Promise<boolean> {
  if (toolIdFromUrl(router.url) !== tool) return router.navigate(['/', tool], { replaceUrl: replace });
  return router.navigateByUrl('/', { skipLocationChange: true, info: by })
    .then((left) => left && router.url === '/' && router.navigate(['/', tool], { replaceUrl: true }));
}
