import { Component, HostListener, inject } from '@angular/core';
import { NavigationEnd, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { SoundService } from './core/services/sound.service';
import { FriendsService } from './core/services/friends.service';
import { CommunityService } from './core/services/community.service';
import { NotificationsService } from './core/services/notifications.service';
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
import { RotateHintComponent } from './shared/rotate-hint.component';
import { ReplacedNoticeComponent } from './shared/replaced-notice.component';
import { startViewport } from './core/viewport';

/** Screens that play the match music; everything else plays the menu music. */
const MATCH_PATHS = ['play', 'arena', 'hafiza', 'sudoku', 'tekrar'];
/**
 * These screens switch to the match music themselves when the countdown starts, so the
 * first-match tutorial and loading don't sound like the game already began behind them.
 * Until then they are silent (no menu music behind the info screens).
 */
const COUNTDOWN_MUSIC_PATHS = ['play', 'hafiza', 'sudoku'];
/** The online arena picks its own music from its screen (room lobby = menu music, match = match music). */
const SELF_MUSIC_PATHS = ['arena'];
const firstSegment = (url: string): string => url.replace(/^\/+/, '').split(/[/?#]/)[0];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, CurtainComponent, EnergyModalComponent, FriendsModalComponent, InviteToastComponent, CurrencyFxComponent, LiveGateComponent, PlayerCardComponent, InboxModalComponent, WelcomeComponent, ChatPanelComponent, SplashComponent, NotificationsPanelComponent, ShortfallModalComponent, RotateHintComponent, ReplacedNoticeComponent],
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
    <app-rotate-hint />
    <app-replaced-notice />
  `,
})
export class AppComponent {
  private sound = inject(SoundService);
  private router = inject(Router);
  private friends = inject(FriendsService);
  private community = inject(CommunityService);
  private notifications = inject(NotificationsService);
  /** No button click sounds on the sign-in screen. */
  private onLogin = false;

  constructor() {
    // Phones and small screens: draw the game on a virtual screen and scale it to fit.
    startViewport();
    // Admin-panel settings (texts, icons, switches, campaigns) stay live while the game is open.
    inject(LiveService).start();
    // Leaving a match: from now on nothing (a countdown, a late timer) may restart the match loop.
    this.router.events.pipe(filter((e): e is NavigationStart => e instanceof NavigationStart)).subscribe((e) => {
      this.sound.allowMatchMusic(MATCH_PATHS.includes(firstSegment(e.url)));
    });
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      // Side windows (friends, mail, notifications) belong to the page they were opened on.
      this.friends.open.set(false);
      this.community.inboxOpen.set(false);
      this.notifications.open.set(false);
      const path = firstSegment(e.urlAfterRedirects);
      this.onLogin = path === 'giris';
      this.sound.allowMatchMusic(MATCH_PATHS.includes(path));
      if (SELF_MUSIC_PATHS.includes(path)) return;
      if (COUNTDOWN_MUSIC_PATHS.includes(path)) {
        this.sound.music(null);
        return;
      }
      // The sign-in screen plays the menu music too; matches have their own loop.
      this.sound.music(MATCH_PATHS.includes(path) ? 'match' : 'menu');
    });
  }

  /**
   * No browser right-click menu in the game: its "Back" item left a running match, and a
   * long press on phones opened it over the board. Text fields and the admin panel keep it.
   */
  @HostListener('document:contextmenu', ['$event'])
  onContextMenu(e: MouseEvent): void {
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, [contenteditable]') || location.hash.startsWith('#/admin')) return;
    e.preventDefault();
  }

  /** Mouse side buttons (back / forward) must not leave a match mid-game either. */
  @HostListener('document:mouseup', ['$event'])
  onMouseUp(e: MouseEvent): void {
    if ((e.button === 3 || e.button === 4) && !location.hash.startsWith('#/admin')) e.preventDefault();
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
