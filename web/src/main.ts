import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { LANG_KEY, langRedirect, stripLang } from './app/core/i18n/i18n';
import { captureFragment } from './app/core/extension/fragment';

// A visitor who chose a language, or whose browser speaks one we have, goes to that language's address first.
let stored: string | null = null;
try { stored = localStorage.getItem(LANG_KEY) ?? sessionStorage.getItem(LANG_KEY); } catch { /* blocked storage */ }
const target = langRedirect(location.pathname, stored, navigator.languages?.length ? navigator.languages : [navigator.language]);

if (target) {
  location.replace(target + location.search + location.hash);
} else {
  // The browser extension opens /open#x=<one-time id>: take the id and drop it from the address before anything else runs.
  if (stripLang(location.pathname) === '/open') captureFragment(window);
  bootstrapApplication(App, appConfig)
    .catch((err) => console.error(err));
}
