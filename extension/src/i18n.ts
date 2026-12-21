/** chrome.i18n.getMessage: the browser picks the language (the browser's UI language, English as the fallback). */
export function t(key: string, substitutions?: string | string[]): string {
  return chrome.i18n.getMessage(key, substitutions);
}

/** Fills `data-i18n` (text), `data-i18n-label` (aria-label) and `data-i18n-placeholder` in an extension page. */
export function translatePage(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n ?? "");
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-label]"))
    el.setAttribute("aria-label", t(el.dataset.i18nLabel ?? ""));
  for (const el of root.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]"))
    el.placeholder = t(el.dataset.i18nPlaceholder ?? "");
  document.documentElement.lang = chrome.i18n.getUILanguage();
}
