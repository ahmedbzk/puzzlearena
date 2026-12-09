import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AnimatedBgComponent } from './animated-bg.component';
import { NavbarComponent } from './navbar.component';

/**
 * Full-screen layout for the menu pages: animated background, slim top bar
 * and a page area that exactly fills the rest of the window.
 * The lobby draws its own game-style HUD, so the top bar is hidden there.
 */
@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [NavbarComponent, RouterOutlet, AnimatedBgComponent],
  template: `
    <app-animated-bg />
    @if (!atLobby()) {
      <app-navbar />
    }
    <main class="page" [class.lobby]="atLobby()"><router-outlet /></main>
  `,
  styles: [
    `
      :host {
        position: relative;
        display: flex;
        flex-direction: column;
        height: calc(var(--vh) * 100);
      }
      app-navbar,
      .page {
        position: relative;
        z-index: 1;
      }
      /* Above the page: the settings pop-up opens from the bar and must cover the page. */
      app-navbar { z-index: 2; }
      .page {
        flex: 1;
        min-height: 0;
        padding: var(--gap) clamp(16px, calc(var(--vw) * 2), 28px);
        display: flex;
        flex-direction: column;
      }
      /* The routed page component fills the page area. */
      :host ::ng-deep .page > :not(router-outlet) {
        flex: 1;
        min-height: 0;
      }
    `,
  ],
})
export class ShellComponent {
  private router = inject(Router);

  readonly atLobby = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects.split('?')[0] === '/'),
    ),
    { initialValue: this.router.url.split('?')[0] === '/' },
  );
}
