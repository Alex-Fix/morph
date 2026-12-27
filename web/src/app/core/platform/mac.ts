/** Whether this looks like a Mac, to show the right shortcut name. */
export function shortcutLabel(platform: string): string {
  return /mac|iphone|ipad/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

/** True on a Mac, where the shortcut keys are shown with ⌘. */
export function isMac(): boolean {
  return shortcutLabel(typeof navigator === 'undefined' ? '' : navigator.platform) === '⌘K';
}
