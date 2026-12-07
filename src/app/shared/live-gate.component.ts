import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LiveService, pickText } from '../core/live/live.service';
import { AuthService } from '../core/services/auth.service';
import { I18nService, TranslatePipe } from '../core/i18n/i18n.service';
import { LogoComponent } from './logo.component';
import { GameIconComponent } from './game-icon.component';

/**
 * Full-screen stop signs set in the admin panel: maintenance, or "this version is too old,
 * update from the store". Admins are let through maintenance (with a strip on top) so they
 * can check the game before opening it again.
 */
@Component({
  selector: 'app-live-gate',
  standalone: true,
  imports: [TranslatePipe, LogoComponent, GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (live.updateRequired()) {
      <div class="gate">
        <div class="card">
          <app-logo [size]="34" />
          <h2><app-icon name="gift" /> {{ 'live.updateTitle' | t }}</h2>
          <p>{{ 'live.updateText' | t }}</p>
          @if (live.flags()?.storeUrl; as url) {
            <a class="candy green" [href]="url" target="_blank" rel="noopener">{{ 'live.updateButton' | t }}</a>
          }
        </div>
      </div>
    } @else if (live.maintenance()) {
      @if (isAdmin()) {
        <div class="strip">{{ 'live.maintenanceAdmin' | t }}</div>
      } @else {
        <div class="gate">
          <div class="card">
            <app-logo [size]="34" />
            <h2><app-icon name="gear" /> {{ 'live.maintenanceTitle' | t }}</h2>
            <p>{{ message() }}</p>
            <button class="candy blue" (click)="live.refresh(true)">{{ 'live.retry' | t }}</button>
          </div>
        </div>
      }
    }
  `,
  styles: [
    `
      .gate {
        position: fixed;
        inset: 0;
        z-index: 5000;
        display: grid;
        place-items: center;
        padding: 20px;
        background: radial-gradient(ellipse at 50% 30%, rgba(76, 29, 149, 0.92), rgba(5, 8, 22, 0.97));
        backdrop-filter: blur(6px);
      }
      .card {
        max-width: 440px;
        padding: 28px 26px;
        border-radius: 24px;
        text-align: center;
        background: linear-gradient(180deg, #2a1f63, #17123b);
        border: 3px solid rgba(255, 255, 255, 0.12);
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
        display: grid;
        gap: 14px;
        justify-items: center;
      }
      h2 { margin: 6px 0 0; font-size: 24px; font-weight: 900; }
      p { margin: 0; color: #c7d2fe; font-size: 16px; line-height: 1.5; white-space: pre-line; }
      .candy { text-decoration: none; padding: 12px 26px; font-size: 18px; }
      .strip {
        position: fixed;
        top: 0;
        left: 50%;
        transform: translateX(-50%);
        z-index: 5000;
        padding: 4px 14px;
        border-radius: 0 0 10px 10px;
        font-size: 12px;
        font-weight: 900;
        color: #1c1917;
        background: #fbbf24;
        pointer-events: none;
      }
    `,
  ],
})
export class LiveGateComponent {
  readonly live = inject(LiveService);
  private auth = inject(AuthService);
  private i18n = inject(I18nService);
  private router = inject(Router);

  readonly isAdmin = computed(() => this.auth.user()?.role === 'admin');
  readonly message = computed(() => pickText(this.live.flags()?.maintenance.message, this.i18n.lang()) || this.i18n.t('live.maintenanceText'));
}
