import { APP_BASE_HREF } from '@angular/common';
import { ApplicationConfig, provideBrowserGlobalErrorListeners, isDevMode } from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { baseFor } from './core/i18n/i18n';
import { routes } from './app.routes';
import { SeoTitleStrategy } from './core/seo/seo.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Pages in another language live under a prefix (/pl/...). The router works under it, so every link and route keeps its plain path.
    { provide: APP_BASE_HREF, useFactory: () => baseFor(location.pathname) },
    { provide: TitleStrategy, useExisting: SeoTitleStrategy },
    provideRouter(routes, withComponentInputBinding()),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
