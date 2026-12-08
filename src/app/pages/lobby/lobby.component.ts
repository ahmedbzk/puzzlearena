import { ChatService } from '../../core/chat/chat.service';
import { CampaignsComponent } from '../../shared/campaigns.component';
import { LiveService } from '../../core/live/live.service';
import { EnergyPillComponent } from '../../shared/energy/energy-pill.component';
import { FriendsService } from '../../core/services/friends.service';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, RewardSummary } from '../../core/api/api.service';
import { GAMES, gameInfo } from '../../core/games';
import { DailyChallengeService } from '../../core/services/daily-challenge.service';
import { AuthService } from '../../core/services/auth.service';
import { tierStyle } from '../../core/tiers';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { LogoComponent } from '../../shared/logo.component';
import { DailyRewardModalComponent } from '../../shared/modals/daily-reward-modal.component';
import { QuestsModalComponent } from '../../shared/modals/quests-modal.component';
import { SeasonPassModalComponent } from '../../shared/modals/season-pass-modal.component';
import { SettingsModalComponent } from '../../shared/modals/settings-modal.component';
import { FxTargetDirective } from '../../shared/currency-fx.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { CurrencyFxService } from '../../core/services/currency-fx.service';
import { LevelBarComponent } from '../../shared/level-bar.component';
import { AchievementsModalComponent } from '../../shared/community/achievements-modal.component';
import { CommunityService } from '../../core/services/community.service';
import { NotificationsService } from '../../core/services/notifications.service';

/**
 * Game-style lobby HUD: profile top-left, coins + menu top-right, side buttons,
 * the player's avatar on a stage in the middle, rewards + big OYNA at the bottom.
 */
@Component({
  selector: 'app-lobby',
  standalone: true,
  imports: [LevelBarComponent, EnergyPillComponent, TranslatePipe, AvatarComponent, LogoComponent, DailyRewardModalComponent, QuestsModalComponent, SeasonPassModalComponent, SettingsModalComponent, FxTargetDirective, GameIconComponent, CampaignsComponent, AchievementsModalComponent],
  templateUrl: './lobby.component.html',
  styleUrl: './lobby.component.scss',
})
export class LobbyComponent implements OnInit {
  readonly friends = inject(FriendsService);
  readonly community = inject(CommunityService);
  readonly chat = inject(ChatService);
  readonly notifications = inject(NotificationsService);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  readonly fx = inject(CurrencyFxService);
  readonly games = GAMES;
  readonly tier = tierStyle;
  readonly menuOpen = signal(false);
  private api = inject(ApiService);
  readonly summary = signal<RewardSummary | null>(null);
  readonly modal = signal<'daily' | 'quests' | 'season' | 'settings' | 'achievements' | null>(null);

  readonly daily = inject(DailyChallengeService);
  private live = inject(LiveService);
  /** Günün Oyunu card hides when the panel closes it or the day's game. */
  readonly dailyOpen = computed(() => this.live.isModeOpen('dailyChallenge') && (!this.daily.state()?.game || this.live.isGameOpen(this.daily.state()!.game)));
  readonly dailyGame = computed(() => gameInfo(this.daily.state()?.game));
  /** Under the Günün Oyunu button: today's game, my rank, or a reward waiting. */
  readonly dailyHint = computed(() => {
    const s = this.daily.state();
    if (!s) return translate('lobby.dailyGameHint');
    if (s.pending.length) return translate('lobby.dailyGameReward');
    if (s.me?.status === 'finished') return translate('lobby.dailyGameDone', { rank: s.me.rank ?? '-' });
    if (s.me) return translate('lobby.dailyGameUsed');
    return `${this.dailyGame()?.short ?? ''} · ${translate('lobby.dailyGameNow')}`;
  });

  ngOnInit(): void {
    this.loadSummary(true);
    void this.daily.load();
    this.community.refreshAchievements();
  }

  /** Lobby badges; on the first visit of the session the daily reward pops up by itself. */
  loadSummary(autoOpen = false): void {
    this.api.rewardSummary().subscribe({
      next: (s) => {
        this.summary.set(s);
        if (autoOpen && s.dailyAvailable && !sessionStorageFlag('pa.dailyShown')) this.modal.set('daily');
      },
    });
  }


  open(modal: 'daily' | 'quests' | 'season' | 'settings' | 'achievements'): void {
    this.menuOpen.set(false);
    this.modal.set(modal);
  }
  /** The centre avatar scales with the window height. */
  readonly heroSize = signal(this.calcHeroSize());

  @HostListener('window:resize')
  onResize(): void {
    this.heroSize.set(this.calcHeroSize());
  }

  private calcHeroSize(): number {
    return Math.round(Math.min(250, Math.max(120, window.innerHeight * 0.25)));
  }

  go(path: string, query?: Record<string, string>): void {
    this.menuOpen.set(false);
    this.router.navigate([path], query ? { queryParams: query } : {});
  }

  /** Big OYNA: first pick a game, then its own lobby shows the modes. */
  play(): void {
    this.go('/oyunlar');
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/giris']);
  }

  @HostListener('document:keydown.escape')
  closeMenu(): void {
    this.menuOpen.set(false);
    this.modal.set(null);
  }
}

/** Returns true if the flag was already set this session; sets it otherwise. */
function sessionStorageFlag(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return true;
    sessionStorage.setItem(key, '1');
  } catch {
    /* storage unavailable: just show it */
  }
  return false;
}
