import { Component, inject } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { LogoComponent } from '../logo.component';
import { CurtainService } from './curtain.service';

/**
 * Two paper panels that close from the left and right edges and open again,
 * with the logo faintly visible in the middle. Also renders the splash screen.
 */
@Component({
  selector: 'app-curtain',
  standalone: true,
  imports: [LogoComponent, TranslatePipe],
  template: `
    <div class="curtain" [attr.data-state]="curtain.state()">
      <div class="panel left"><span class="fold"></span></div>
      <div class="panel right"><span class="fold"></span></div>
      <div class="center">
        <app-logo [size]="curtain.state() === 'splash' ? 56 : 40" />
        @if (curtain.state() === 'splash') {
          <p class="tagline">{{ 'common.tagline' | t }}</p>
          <div class="loader"><span></span></div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .curtain {
        position: fixed;
        inset: 0;
        z-index: 1000;
        pointer-events: none;
        perspective: 1600px;
      }
      .curtain[data-state='idle'] { visibility: hidden; }
      .curtain:not([data-state='idle']) { pointer-events: all; }

      /* Paper panels: subtle grain, folded edge, hinge on the outer side. */
      .panel {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 50.5%;
        background:
          radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px) 0 0 / 5px 5px,
          linear-gradient(135deg, #2a1f6e 0%, #1a1446 45%, #0f1433 100%);
        box-shadow: 0 0 24px rgba(0, 0, 0, 0.5);
        /* Composited 3D transform only: smooth even while the next page renders. */
        transition: transform 650ms cubic-bezier(0.76, 0, 0.24, 1);
        will-change: transform;
        backface-visibility: hidden;
        transform: translate3d(0, 0, 0);
      }
      .left { left: 0; transform-origin: left center; border-right: 2px solid rgba(255, 255, 255, 0.08); }
      .right {
        right: 0;
        transform-origin: right center;
        border-left: 2px solid rgba(255, 255, 255, 0.08);
        background:
          radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px) 0 0 / 5px 5px,
          linear-gradient(225deg, #0f3a4f 0%, #14285a 45%, #0f1433 100%);
      }
      .fold {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 70px;
        pointer-events: none;
      }
      .left .fold { right: 0; background: linear-gradient(90deg, transparent, rgba(0, 0, 0, 0.35)); }
      .right .fold { left: 0; background: linear-gradient(270deg, transparent, rgba(0, 0, 0, 0.35)); }

      /* Open (hidden) position: folded back past the screen edges like paper flaps. */
      .curtain[data-state='idle'] .left,
      .curtain[data-state='opening'] .left { transform: translate3d(-102%, 0, 0) rotateY(18deg); }
      .curtain[data-state='idle'] .right,
      .curtain[data-state='opening'] .right { transform: translate3d(102%, 0, 0) rotateY(-18deg); }
      .curtain[data-state='opening'] .panel { transition-duration: 800ms; }

      .center {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        opacity: 0;
        transition: opacity 0.35s ease 0.15s;
      }
      /* The logo shows faintly while the panels are shut, fully on the splash screen. */
      .curtain[data-state='closed'] .center { opacity: 0.55; }
      .curtain[data-state='splash'] .center { opacity: 1; animation: splashIn 0.6s ease-out both; }
      .tagline { margin: 0; color: #c7d2fe; letter-spacing: 3px; text-transform: uppercase; font-size: 13px; font-weight: 700; }
      .loader {
        width: 260px;
        height: 8px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.12);
        overflow: hidden;
        span {
          display: block;
          height: 100%;
          border-radius: inherit;
          background: linear-gradient(90deg, #7c5cff, #22d3ee, #fbbf24);
          animation: load 1.9s ease-in-out forwards;
        }
      }
      @keyframes load { from { width: 4%; } to { width: 100%; } }
      @keyframes splashIn { from { opacity: 0; transform: scale(0.9); } }
    `,
  ],
})
export class CurtainComponent {
  readonly curtain = inject(CurtainService);

  constructor() {
    const router = inject(Router);
    router.events.subscribe((e) => {
      if (e instanceof NavigationEnd || e instanceof NavigationError) this.curtain.open();
      // A cancelled navigation (e.g. redirect to login) is followed by another one;
      // only reopen if nothing else is pending.
      if (e instanceof NavigationCancel) {
        setTimeout(() => {
          if (!router.getCurrentNavigation()) this.curtain.open();
        }, 50);
      }
    });
  }
}
