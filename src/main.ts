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
  .catch((err) => console.error(err))
  .finally(handOverBoot);

/**
 * The app's own loading screen is up now, under the boot screen from index.html (same colours).
 * Once its logo has finished popping in, the boot logo glides onto it, then the boot screen fades:
 * the logo never jumps, only the loader appears.
 */
function handOverBoot(): void {
  const boot = document.getElementById('boot');
  if (!boot) return;
  const done = () => {
    boot.classList.add('gone');
    setTimeout(() => boot.remove(), 500);
  };
  setTimeout(() => {
    const from = boot.querySelector('img')?.getBoundingClientRect();
    const to = document.querySelector('app-splash .splash:is([data-phase="loading"], [data-phase="hello"]) .logo img')?.getBoundingClientRect();
    if (!from || !to || !from.width || !to.width) return done();
    const img = boot.querySelector('img') as HTMLImageElement;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    img.style.animation = 'none'; // its pop-in keeps a transform that would win over ours
    img.style.transition = 'transform 0.5s cubic-bezier(0.3, 0, 0.2, 1)';
    img.style.transform = `translate(${dx}px, ${dy}px) scale(${to.width / from.width})`;
    setTimeout(done, 500);
  }, 850); // the splash logo's pop-in (logoIn, 0.8 s)
}

// Installable app (home screen, full screen). Browsers allow it only on https or localhost.
if (!isDevMode() && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
