import { ChatService } from '../../core/chat/chat.service';
import { OfferCardComponent } from './offer-card.component';
import { SoundService } from '../../core/services/sound.service';
import { MyClanTagComponent } from '../../shared/clan/my-clan-tag.component';
import { viewH } from '../../core/viewport';
import { CampaignsComponent } from '../../shared/campaigns.component';
import { LiveService } from '../../core/live/live.service';
import { EnergyPillComponent } from '../../shared/energy/energy-pill.component';
import { FriendsService } from '../../core/services/friends.service';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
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
import { SupportModalComponent } from '../../shared/modals/support-modal.component';
import { SettingsModalComponent } from '../../shared/modals/settings-modal.component';
import { FxTargetDirective } from '../../shared/currency-fx.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { CurrencyFxService } from '../../core/services/currency-fx.service';
import { LevelBarComponent } from '../../shared/level-bar.component';
import { AchievementsModalComponent } from '../../shared/community/achievements-modal.component';
import { ClanModalComponent } from '../../shared/clan/clan-modal.component';
import { ClanLockedModalComponent } from '../../shared/clan/clan-locked-modal.component';
import { ClanCrestComponent } from '../../shared/clan/clan-crest.component';
import { ClanService } from '../../core/services/clan.service';
import { PhoneNotifyService } from '../../core/services/phone-notify.service';
import { TournamentModalComponent, TournamentView } from '../../shared/modals/tournament-modal.component';
import { CLAN_UNLOCK_LEVEL, TOURNAMENT_ENABLED } from '../../core/features';
import { SeasonEndModalComponent } from '../../shared/modals/season-end-modal.component';
import { SeasonService, SeasonView } from '../../core/services/season.service';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/api/api.service';
import { CommunityService } from '../../core/services/community.service';
import { NotificationsService } from '../../core/services/notifications.service';
import { ArenaClient } from '../../core/arena/arena-client.service';

type LobbyModal = 'daily' | 'quests' | 'season' | 'settings' | 'support' | 'achievements' | 'tournament' | 'clan' | 'clanLocked';

/**
 * Game-style lobby HUD: profile top-left, coins + menu top-right, side buttons,
 * the player's avatar on a stage in the middle, rewards + big OYNA at the bottom.
 */
@Component({
  selector: 'app-lobby',
  standalone: true,
  imports: [OfferCardComponent, MyClanTagComponent, LevelBarComponent, EnergyPillComponent, TranslatePipe, AvatarComponent, LogoComponent, DailyRewardModalComponent, QuestsModalComponent, SeasonPassModalComponent, SettingsModalComponent, SupportModalComponent, FxTargetDirective, GameIconComponent, CampaignsComponent, AchievementsModalComponent, TournamentModalComponent, SeasonEndModalComponent, ClanModalComponent, ClanLockedModalComponent, ClanCrestComponent],
  templateUrl: './lobby.component.html',
  styleUrl: './lobby.component.scss',
})
export class LobbyComponent implements OnInit {
  readonly friends = inject(FriendsService);
  readonly community = inject(CommunityService);
  readonly clans = inject(ClanService);
  private readonly phone = inject(PhoneNotifyService);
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
  readonly modal = signal<LobbyModal | 'seasonEnd' | null>(null);
  private route = inject(ActivatedRoute);
  private arena = inject(ArenaClient);
  /** A running online match this player left (app reloaded or closed): offered as "Oyuna katıl". */
  readonly rejoin = signal<{ game: string } | null>(null);
  private destroyRef = inject(DestroyRef);
  private http = inject(HttpClient);
  private seasons = inject(SeasonService);
  /** Saturday tournament: live now, or last week's reward waiting. */
  readonly tournament = signal<TournamentView | null>(null);
  readonly tournamentOn = TOURNAMENT_ENABLED;
  /** Clans open at level 5 (a member who is already in one keeps it). */
  readonly clanUnlockLevel = CLAN_UNLOCK_LEVEL;
  readonly clanLocked = computed(() => !this.clans.clan() && (this.auth.user()?.level ?? 0) < CLAN_UNLOCK_LEVEL);
  /** The season that just ended (celebrated once). */
  readonly seasonEnd = signal<SeasonView | null>(null);
  readonly tourHint = computed(() => {
    const t = this.tournament();
    if (!t) return translate('tour.hint');
    if (t.last.me && !t.last.me.claimed) return translate('tour.rewardReady');
    return translate(t.live ? 'tour.liveNow' : 'tour.hint');
  });
  /** Daily card: the streak the next claim keeps alive. */
  readonly streakHint = computed(() => {
    const s = this.summary();
    if (s?.dailyAvailable) {
      const day = s.trackDay ?? s.streak ?? 1;
      return translate(day >= 2 ? 'lobby.streakKeep' : 'lobby.dailyReady', { n: day });
    }
    return translate(s?.streak && s.streak >= 2 ? 'lobby.streakDone' : 'lobby.dailyTomorrow', { n: s?.streak ?? 0 });
  });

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

  /** Asks the arena whether a match is still waiting; bot matches are never resumed. */
  private checkRejoin(): void {
    this.arena
      .request<{ inRoom: boolean; game?: string }>('arena:status')
      .then((r) => this.rejoin.set(r.ok && r.inRoom ? { game: r.game ?? 'jigsaw' } : null))
      .catch(() => undefined);
  }

  rejoinMatch(): void {
    this.rejoin.set(null);
    void this.router.navigate(['/arena'], { queryParams: { rejoin: 1 } });
  }

  ngOnInit(): void {
    // A bell notification can open a window here ("/?modal=clan"), also while the lobby is
    // already open (the page is not rebuilt then, only its query changes).
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const want = q.get('modal');
      if (want === 'support') {
        this.open('support');
        void this.router.navigate([], { queryParams: { modal: null }, queryParamsHandling: 'merge', replaceUrl: true });
        return;
      }
      if (want !== 'clan') return;
      this.open(this.clanLocked() ? 'clanLocked' : 'clan');
      void this.router.navigate([], { queryParams: { modal: null }, queryParamsHandling: 'merge', replaceUrl: true });
    });
    this.notifications.refresh();
    this.checkRejoin();
    this.loadSummary(true);
    void this.daily.load();
    if (TOURNAMENT_ENABLED) this.loadTournament();
    this.seasons.current().subscribe({
      next: (s) => {
        const key = s.lastSeason?.key;
        if (!key || localStorage.getItem('pa.seasonEndSeen') === key) return;
        this.seasonEnd.set(s);
        // The daily reward pop-up goes first; the celebration waits for it.
        if (!this.modal()) this.modal.set('seasonEnd');
      },
      error: () => undefined,
    });
    this.community.refreshAchievements();
  }

  /** Lobby badges; on the first visit of the session the daily reward pops up by itself. */
  loadSummary(autoOpen = false): void {
    this.api.rewardSummary().subscribe({
      next: (s) => {
        this.summary.set(s);
        const resetAt = this.auth.user()?.energy?.resetAt;
        if (resetAt) this.phone.visit(s.dailyAvailable, resetAt);
        if (autoOpen && s.dailyAvailable && !sessionStorageFlag('pa.dailyShown')) this.modal.set('daily');
      },
    });
  }


  loadTournament(): void {
    this.http.get<TournamentView>(API_URL + '/tournament').subscribe({ next: (t) => this.tournament.set(t), error: () => undefined });
  }

  closeSeasonEnd(): void {
    const key = this.seasonEnd()?.lastSeason?.key;
    if (key) localStorage.setItem('pa.seasonEndSeen', key);
    this.seasonEnd.set(null);
    this.modal.set(null);
  }

  /** After the daily pop-up: the season celebration, if it is still waiting. */
  closeDaily(): void {
    this.modal.set(this.seasonEnd() ? 'seasonEnd' : null);
  }

  open(modal: LobbyModal): void {
    this.menuOpen.set(false);
    this.modal.set(modal);
  }
  /** The centre avatar scales with the window height. */
  private sound = inject(SoundService);
  readonly heroSize = signal(this.calcHeroSize());

  /** Tapping the hero: a little hop and a puff of hearts/stars. */
  readonly hop = signal(0);
  readonly hearts = signal<{ id: number; x: number; r: number; d: number; c: string }[]>([]);
  private heartId = 0;

  poke(): void {
    this.hop.update((n) => n + 1);
    this.sound.ui();
    const puff = Array.from({ length: 5 }, () => ({
      id: ++this.heartId,
      x: Math.round((Math.random() - 0.5) * 160),
      r: Math.round((Math.random() - 0.5) * 50),
      d: 900 + Math.round(Math.random() * 500),
      c: ['💖', '⭐', '💜', '✨', '💛'][Math.floor(Math.random() * 5)],
    }));
    this.hearts.update((h) => [...h, ...puff].slice(-20));
    const ids = new Set(puff.map((p) => p.id));
    setTimeout(() => this.hearts.update((h) => h.filter((x) => !ids.has(x.id))), 1500);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.heroSize.set(this.calcHeroSize());
  }

  private calcHeroSize(): number {
    return Math.round(Math.min(250, Math.max(120, viewH() * 0.25)));
  }

  go(path: string, query?: Record<string, string>): void {
    this.menuOpen.set(false);
    this.router.navigate([path], query ? { queryParams: query } : {});
  }

  /** Big OYNA: one screen with quick match (any or some games), rooms and the other modes. */
  play(): void {
    this.go('/oyna');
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
