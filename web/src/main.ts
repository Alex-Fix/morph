import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { LANG_KEY, langRedirect } from './app/core/i18n/i18n';

// A visitor who chose a language, or whose browser speaks one we have, goes to that language's address first.
let stored: string | null = null;
try { stored = localStorage.getItem(LANG_KEY) ?? sessionStorage.getItem(LANG_KEY); } catch { /* blocked storage */ }
const target = langRedirect(location.pathname, stored, navigator.languages?.length ? navigator.languages : [navigator.language]);

if (target) {
  location.replace(target + location.search + location.hash);
} else {
  bootstrapApplication(App, appConfig)
    .catch((err) => console.error(err));
}
