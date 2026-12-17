import { EnergyPillComponent } from './energy/energy-pill.component';
import { FriendsService } from '../core/services/friends.service';
import { NotificationsService } from '../core/services/notifications.service';
import { Component, inject, signal } from '@angular/core';
import { SettingsModalComponent } from './modals/settings-modal.component';
import { FxTargetDirective } from './currency-fx.component';
import { GameIconComponent } from './game-icon.component';
import { CurrencyFxService } from '../core/services/currency-fx.service';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { TranslatePipe } from '../core/i18n/i18n.service';
import { AvatarComponent } from './avatar.component';
import { NavBackService } from './nav-back.service';

/**
 * Top bar for every page except the lobby (which has its own HUD):
 * a big back button (+ the page's title) on the left, coins + player + "Lobiye Dön" on the right.
 */
@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [EnergyPillComponent, RouterLink, AvatarComponent, TranslatePipe, SettingsModalComponent, FxTargetDirective, GameIconComponent],
  template: `
    <nav class="bar">
      <button class="pa-back nb-back" (click)="back.go()" [title]="'nav.back' | t"><app-icon name="arrow-left" /><span>{{ 'nav.back' | t }}</span></button>
      @if (back.title(); as t) {
        <h1 class="nb-title">{{ t }}</h1>
      }

      <div class="right">
        @if (auth.user(); as u) {
          <button class="pill friends" (click)="friends.show()" [title]="'social.friends' | t">
            <app-icon name="friends" />
            @if (friends.incoming()) {
              <span class="badge">{{ friends.incoming() }}</span>
            }
          </button>
          <button class="pill bell" (click)="notifications.show()" [title]="'notif.title' | t">
            <app-icon name="bell" />
            @if (notifications.badge()) {
              <span class="dot"></span>
            }
          </button>
          <app-energy-pill />
          <a class="pill coins gems" fxTarget="gems" routerLink="/market" [queryParams]="{ tab: 'gems' }" [title]="'social.buyGems' | t">
            <app-icon name="gem" /> {{ fx.value('gems') }} <span class="plus"><app-icon name="plus" /></span>
          </a>
          <a class="pill coins" fxTarget="coins" routerLink="/market" [queryParams]="{ tab: 'coins' }" [title]="'lobby.buyCoins' | t">
            <app-icon name="coin" /> {{ fx.value('coins') }} <span class="plus"><app-icon name="plus" /></span>
          </a>
          <a class="me" routerLink="/profil" [title]="'lobby.profile' | t">
            <app-avatar [emoji]="u.avatar" [frame]="u.frame?.value" [size]="36" />
            <span class="me-text">
              <strong>{{ u.username }}</strong>
              <small>{{ 'nav.level' | t }} {{ u.level }}</small>
            </span>
          </a>
        }
        <button class="pill gear" (click)="settings.set(true)" [title]="'social.settingsHint' | t"><app-icon name="gear" /></button>
        <a class="home" routerLink="/">{{ 'nav.backToLobby' | t }}</a>
      </div>
    </nav>
    @if (settings()) {
      <app-settings-modal (closed)="settings.set(false)" />
    }
  `,
  styles: [
    `
      :host { flex: none; }
      .bar {
        height: var(--nav-h);
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 0 clamp(16px, calc(var(--vw) * 2), 28px);
        background: rgba(8, 11, 28, 0.55);
        backdrop-filter: blur(14px);
        border-bottom: 1px solid var(--panel-border);
      }
      .right { margin-left: auto; display: flex; align-items: center; gap: 12px; }
      .nb-back {
        flex: none;
        width: auto !important;
        height: 46px !important;
        display: flex !important;
        align-items: center;
        gap: 6px;
        padding: 0 16px 0 10px !important;
        font-family: var(--font-display);
        font-size: 20px;
        color: #fff;
        text-shadow: 0 2px 0 rgba(0, 0, 0, 0.5);
        app-icon { width: 28px !important; height: 28px !important; }
      }
      .nb-title {
        margin: 0;
        font-family: var(--font-display);
        font-weight: 400;
        font-size: 24px;
        color: #fff;
        text-shadow: 0 2px 0 rgba(0, 0, 0, 0.4);
        white-space: nowrap;
      }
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
      .friends { position: relative; border: none; cursor: pointer; color: #fff; background: rgba(255, 255, 255, 0.08); font-size: 16px; }
      .friends .badge { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 99px; font-size: 11px; font-weight: 900; background: #ef4444; display: grid; place-items: center; }
      .bell { position: relative; border: none; cursor: pointer; padding: 5px 10px; color: #fff; background: rgba(255, 255, 255, 0.08); font-size: 18px; }
      .bell .dot { position: absolute; top: 2px; right: 4px; width: 11px; height: 11px; border-radius: 50%; background: #ef4444; border: 2px solid #0b0f24; box-shadow: 0 0 8px rgba(239, 68, 68, 0.8); }
      .coins.gems { background: rgba(34, 211, 238, 0.15); color: #a5f3fc; }
      .plus {
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        font-size: 17px;
        filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45));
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
      .gear { border: none; cursor: pointer; padding: 5px 10px; font-size: 18px; color: #fff; background: rgba(255, 255, 255, 0.08); transition: transform 0.15s; }
      .gear:hover { transform: rotate(25deg); }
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
  readonly friends = inject(FriendsService);
  readonly notifications = inject(NotificationsService);
  readonly auth = inject(AuthService);
  readonly fx = inject(CurrencyFxService);
  readonly settings = signal(false);
  readonly back = inject(NavBackService);
}
