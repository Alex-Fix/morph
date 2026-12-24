/** Helpers for the specs of the tools that use `<app-file-drop>`. */

/** Chooses files with the button of the page. */
export function pickFiles(el: HTMLElement, ...files: File[]): void {
  const input = el.querySelector<HTMLInputElement>('app-file-drop input[type=file]')!;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

/** Drops files on an element. False when the page left them to the browser, which would then open them. */
export function dropFiles(target: EventTarget, ...files: File[]): boolean {
  const ev = Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files, dropEffect: 'copy' } });
  target.dispatchEvent(ev);
  return ev.defaultPrevented;
}

export const zoneName = (el: HTMLElement) => el.querySelector('app-file-drop .name')?.textContent;
export const zoneError = (el: HTMLElement) => el.querySelector('app-file-drop [role=alert]')?.textContent;
/** What a screen reader hears from the zone. */
export const zoneSaid = (el: HTMLElement) => el.querySelector('app-file-drop [role=status]')?.textContent;
