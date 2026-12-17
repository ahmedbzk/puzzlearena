import { ApplicationConfig, ErrorHandler } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { NavigationError, provideRouter, withHashLocation, withNavigationErrorHandler } from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './core/api/api.service';
import { sessionExpiredInterceptor } from './core/services/auth.service';
import { ReportingErrorHandler } from './core/error-report';

const RELOAD_KEY = 'pa.chunkReload';

/**
 * A page left open across a new build (a deploy, or the dev server rebuilding) still asks for the
 * old screen files, which no longer exist: the button then silently does nothing. Reload once at
 * the screen the player wanted; the fresh page has the new file names.
 */
function reloadOnStaleChunk(e: NavigationError): void {
  const msg = String((e.error as Error)?.message ?? e.error);
  if (!/dynamically imported module|Importing a module script failed|Loading chunk|error loading dynamically/i.test(msg)) return;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 10_000) return; // already tried: don't loop if the server is really down
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    /* storage unavailable: reload anyway */
  }
  location.hash = e.url;
  location.reload();
}

export const appConfig: ApplicationConfig = {
  providers: [
    // Hash URLs work when the app is loaded from file:// inside Electron (Steam build).
    provideRouter(routes, withHashLocation(), withNavigationErrorHandler(reloadOnStaleChunk)),
    provideHttpClient(withInterceptors([authInterceptor, sessionExpiredInterceptor])),
    // Errors players hit go to the panel's "Hatalar" page.
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
  ],
};
