// What happens when the browser reports an install or an update (`runtime.onInstalled`).
/** The welcome page, a page of the package. */
export const WELCOME_PAGE = "welcome.html";

export interface InstallDeps {
  rebuildMenus(): Promise<void>;
  cleanUp(): Promise<void>;
  openTab(url: string): Promise<unknown>;
}

/**
 * Menus are rebuilt every time. The welcome page opens once, after the first install only: never after an update of the
 * extension or of the browser. Nothing is stored for it and no permission is needed.
 */
export function onInstalled(details: { reason?: string } | undefined, deps: InstallDeps): void {
  void deps.rebuildMenus().catch(() => undefined);
  void deps.cleanUp().catch(() => undefined);
  if (details?.reason === "install") void deps.openTab(WELCOME_PAGE).catch(() => undefined);
}
