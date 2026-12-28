import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { LANG_KEY, LANG_OFFER_KEY, browserLangs, followLangs, langRedirect, readChoice, stripLang } from './app/core/i18n/i18n';
import { captureFragment } from './app/core/extension/fragment';

// A visitor who chose a language goes to that language's address first. Everyone else stays on the page they opened and is offered their
// browser's language (language-offer.ts). Only the installed app still follows the browser's language by itself: it always starts at "/",
// whatever language it was installed from.
const installed = matchMedia('(display-mode: standalone)').matches;
const target = langRedirect(location.pathname, readChoice(LANG_KEY), followLangs(installed, !!readChoice(LANG_OFFER_KEY), browserLangs(navigator)));

if (target) {
  location.replace(target + location.search + location.hash);
} else {
  // The browser extension opens /open#x=<one-time id>: take the id and drop it from the address before anything else runs.
  if (stripLang(location.pathname) === '/open') captureFragment(window);
  bootstrapApplication(App, appConfig)
    .catch((err) => console.error(err));
}
