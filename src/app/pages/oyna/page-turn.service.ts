import { ApplicationRef, Injectable, inject } from '@angular/core';
import { NavigationExtras, Router } from '@angular/router';
import { OTHER_MODES } from './play-launcher.service';

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => Promise<void>) => { finished: Promise<void> } };

/**
 * Moving between OYNA and the mode screens turns a page: going on (to a mode further down the
 * list) pulls the old page from the top-right corner to the bottom-left; going back lays the
 * page down again from the bottom-left to the top-right. Styles: styles.scss (oyna-page).
 */
@Injectable({ providedIn: 'root' })
export class PageTurnService {
  private router = inject(Router);
  private app = inject(ApplicationRef);
  /** OYNA (Hızlı Maç) first, then the modes in the order of the list on the right. */
  private readonly order: string[] = ['quick', ...OTHER_MODES];

  /** Place of a URL in the list, or -1 when it is not one of these screens. */
  private place(url: string): number {
    const m = url.split(/[?#]/)[0].match(/^\/oyna(?:\/([a-z]+))?$/);
    if (!m) return -1;
    return m[1] ? this.order.indexOf(m[1]) : 0;
  }

  go(commands: string[], extras?: NavigationExtras): void {
    const from = this.place(this.router.url);
    const to = this.place(this.router.createUrlTree(commands).toString());
    const doc = document as ViewTransitionDoc;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (from < 0 || to < 0 || from === to || !doc.startViewTransition || still) {
      void this.router.navigate(commands, extras);
      return;
    }
    const root = document.documentElement;
    root.dataset['turn'] = to > from ? 'fwd' : 'back';
    const t = doc.startViewTransition(async () => {
      await this.router.navigate(commands, extras);
      this.app.tick();
    });
    void t.finished.finally(() => delete root.dataset['turn']);
  }
}
