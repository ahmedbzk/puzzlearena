import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

/**
 * The app was (re)opened on a match screen: the phone reloaded the page after it sat in the
 * background, or the player reloaded. Open on the lobby instead of dropping into a match (a
 * bot match would start over); a running online match is offered there ("Oyuna katıl").
 */
if (/^#\/(play|arena|sudoku|hafiza)(?=[/?]|$)/.test(location.hash)) {
  history.replaceState(history.state, '', location.pathname + location.search + '#/');
}

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));

// Installable app (home screen, full screen). Browsers allow it only on https or localhost.
if (!isDevMode() && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
