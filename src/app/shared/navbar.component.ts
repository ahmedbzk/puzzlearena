import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { AvatarComponent } from './avatar.component';
import { LogoComponent } from './logo.component';

/**
 * Top bar for every page except the lobby (which has its own HUD):
 * the logo on the left, coins + player + a big "Lobiye Dön" button on the right.
 */
@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [RouterLink, AvatarComponent, LogoComponent, TranslatePipe],
  template: `
    <nav class="bar">
      <app-logo [size]="26" />

      <div class="right">
        @if (auth.user(); as u) {
          <a class="pill coins gems" routerLink="/market" [queryParams]="{ tab: 'gems' }" title="Elmas al">
            💎 {{ u.gems }} <span class="plus">+</span>
          </a>
          <a class="pill coins" routerLink="/market" [queryParams]="{ tab: 'coins' }" [title]="'lobby.buyCoins' | t">
            🪙 {{ u.coins }} <span class="plus">+</span>
          </a>
          <a class="me" routerLink="/profil" [title]="'lobby.profile' | t">
            <app-avatar [emoji]="u.avatar" [frame]="u.frame?.value" [size]="36" />
            <span class="me-text">
              <strong>{{ u.username }}</strong>
              <small>{{ 'nav.level' | t }} {{ u.level }}</small>
            </span>
          </a>
        }
        <a class="home" routerLink="/">🏠 {{ 'nav.backToLobby' | t }}</a>
      </div>
    </nav>
  `,
  styles: [
    `
      :host { flex: none; }
      .bar {
        height: var(--nav-h);
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 0 clamp(16px, 2vw, 28px);
        background: rgba(8, 11, 28, 0.55);
        backdrop-filter: blur(14px);
        border-bottom: 1px solid var(--panel-border);
      }
      .right { margin-left: auto; display: flex; align-items: center; gap: 12px; }
      .pill {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px 6px 5px 12px;
        border-radius: 999px;
        font-weight: 800;
        font-size: 14px;
        white-space: nowrap;
        text-decoration: none;
      }
      .coins { background: rgba(251, 191, 36, 0.15); color: #fde68a; }
      .coins.gems { background: rgba(34, 211, 238, 0.15); color: #a5f3fc; }
      .plus {
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: #22c55e;
        color: #fff;
        font-size: 15px;
      }
      .me {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 3px 10px 3px 3px;
        border-radius: 999px;
        text-decoration: none;
        color: var(--text);
        &:hover { background: rgba(255, 255, 255, 0.06); }
      }
      .me-text { display: flex; flex-direction: column; line-height: 1.15; }
      .me-text strong { font-size: 14px; }
      .me-text small { font-size: 11px; color: var(--text-dim); }
      /* Chunky game-style button, same family as the lobby buttons. */
      .home {
        padding: 9px 18px;
        border-radius: 14px;
        border-bottom: 4px solid rgba(0, 0, 0, 0.35);
        font-weight: 900;
        font-size: 15px;
        color: #3b1d00;
        text-decoration: none;
        white-space: nowrap;
        background: linear-gradient(180deg, #ffe066, #fbbf24 55%, #f59e0b);
        box-shadow: 0 8px 20px rgba(251, 191, 36, 0.35);
        transition: transform 0.12s, filter 0.15s, border-bottom-width 0.12s;
        &:hover { filter: brightness(1.08); transform: translateY(-1px); }
        &:active { transform: translateY(2px); border-bottom-width: 2px; }
      }
    `,
  ],
})
export class NavbarComponent {
  readonly auth = inject(AuthService);
}
