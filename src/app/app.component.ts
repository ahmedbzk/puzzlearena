import { Component, HostListener, inject } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SoundService } from './core/services/sound.service';
import { CurtainComponent } from './shared/curtain/curtain.component';
import { EnergyModalComponent } from './shared/energy/energy-modal.component';
import { FriendsModalComponent } from './shared/friends/friends-modal.component';
import { InviteToastComponent } from './shared/friends/invite-toast.component';
import { CurrencyFxComponent } from './shared/currency-fx.component';
import { LiveGateComponent } from './shared/live-gate.component';
import { LiveService } from './core/live/live.service';
import { PlayerCardComponent } from './shared/community/player-card.component';
import { InboxModalComponent } from './shared/community/inbox-modal.component';
import { WelcomeComponent } from './shared/community/welcome.component';
import { ChatPanelComponent } from './shared/chat/chat-panel.component';
import { SplashComponent } from './shared/splash/splash.component';
import { NotificationsPanelComponent } from './shared/notifications/notifications-panel.component';
import { ShortfallModalComponent } from './shared/modals/shortfall-modal.component';

/** Screens that play the match music; everything else plays the menu music. */
const MATCH_PATHS = ['play', 'arena', 'hafiza', 'sudoku', 'tekrar'];
/**
 * These screens switch to the match music themselves when the countdown starts, so the
 * first-match tutorial and loading don't sound like the game already began behind them.
 * Until then they are silent (no menu music behind the info screens).
 */
const COUNTDOWN_MUSIC_PATHS = ['play', 'hafiza', 'sudoku'];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CurtainComponent, EnergyModalComponent, FriendsModalComponent, InviteToastComponent, CurrencyFxComponent, LiveGateComponent, PlayerCardComponent, InboxModalComponent, WelcomeComponent, ChatPanelComponent, SplashComponent, NotificationsPanelComponent, ShortfallModalComponent],
  template: `
    <router-outlet />
    <app-curtain />
    <app-energy-modal />
    <app-friends-modal />
    <app-invite-toast />
    <app-inbox-modal />
    <app-notifications-panel />
    <app-player-card />
    <app-chat-panel />
    <app-welcome />
    <app-shortfall-modal />
    <app-currency-fx />
    <app-live-gate />
    <app-splash />
  `,
})
export class AppComponent {
  private sound = inject(SoundService);
  private router = inject(Router);
  /** No button click sounds on the sign-in screen. */
  private onLogin = false;

  constructor() {
    // Admin-panel settings (texts, icons, switches, campaigns) stay live while the game is open.
    inject(LiveService).start();
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const path = e.urlAfterRedirects.replace(/^\/+/, '').split(/[/?#]/)[0];
      this.onLogin = path === 'giris';
      if (COUNTDOWN_MUSIC_PATHS.includes(path)) {
        this.sound.music(null);
        return;
      }
      // The sign-in screen plays the menu music too; matches have their own loop.
      this.sound.music(MATCH_PATHS.includes(path) ? 'match' : 'menu');
    });
  }

  /** Interface click sound for buttons and links (game pieces/cards have their own sounds). */
  @HostListener('document:pointerdown', ['$event'])
  onPointerDown(e: PointerEvent): void {
    // Browsers allow audio only after the first click: start the music then.
    this.sound.unlock();
    const target = (e.target as HTMLElement | null)?.closest('button, a');
    if (this.onLogin || !target || target.closest('.card, .no-ui-sound') || (target as HTMLButtonElement).disabled) return;
    this.sound.ui();
  }
}
