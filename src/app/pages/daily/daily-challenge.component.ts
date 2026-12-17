import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, DailyChallengeReward, errorMessage } from '../../core/api/api.service';
import { ART_THEMES } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { DailyChallengeService } from '../../core/services/daily-challenge.service';
import { FaceComponent } from '../../shared/faces/face.component';
import { useBackgroundGame } from '../../core/background-game.service';
import { TranslateOrPipe, TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { useNavBack } from '../../shared/nav-back.service';

/**
 * "Günün Oyunu": today's randomly chosen game (same board for everyone), one attempt,
 * the day's leaderboard, the reward list and yesterday's rank reward to collect.
 */
@Component({
  selector: 'app-daily-challenge',
  standalone: true,
  imports: [FaceComponent, TranslatePipe, TranslateOrPipe, GameIconComponent, IconsPipe, MedalComponent, NoEmojiPipe],
  templateUrl: './daily-challenge.component.html',
  styleUrls: ['../game/setup.styles.scss', './daily-challenge.component.scss'],
})
export class DailyChallengeComponent implements OnInit, OnDestroy {
  constructor() {
    useNavBack(() => this.back());
  }

  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly daily = inject(DailyChallengeService);

  readonly state = this.daily.state;
  private setBgGame = useBackgroundGame();
  private bgSync = effect(() => this.setBgGame(this.state()?.game), { allowSignalWrites: true });
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly confirming = signal(false);
  readonly claiming = signal(false);
  /** BAŞLA was pressed: the server reveals the board and starts the clock. */
  readonly starting = signal(false);
  readonly claimed = signal<DailyChallengeReward[] | null>(null);
  readonly now = signal(Date.now());
  readonly format = formatTime;
  private timer?: ReturnType<typeof setInterval>;

  readonly game = computed(() => gameInfo(this.state()?.game));
  readonly detail = computed(() => {
    const s = this.state();
    if (!s) return '';
    const size = sizeLabel(s.game, s.size);
    if (s.game === 'jigsaw') return `${size} · ${ART_THEMES.find((t) => t.id === s.picture)?.name ?? ''}`;
    if (s.game === 'sudoku') return `${size} · ${translate('dailyGame.sudokuBlanks', { n: s.size })}`;
    return size;
  });
  /** Earlier results not final yet (a late run may still finish): rewards open in this much time. */
  readonly resultsIn = computed(() => {
    const at = this.state()?.resultsAt;
    return at ? formatTime(Math.max(0, at - this.now())) : null;
  });
  /** "Yenilenmesine 3 sa 21 dk" (a bare "21:35" read like a clock time). */
  readonly resetIn = computed(() => {
    const ms = Math.max(0, (this.state()?.nextResetAt ?? 0) - this.now());
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const t = h > 0 ? translate('time.hm', { h, m }) : m > 0 ? translate('time.m', { m }) : formatTime(ms);
    return translate('dailyGame.resetIn', { t });
  });
  readonly played = computed(() => !!this.state()?.me);
  readonly pendingCoins = computed(() => (this.state()?.pending ?? []).reduce((n, p) => n + p.coins, 0));
  readonly pendingGems = computed(() => (this.state()?.pending ?? []).reduce((n, p) => n + p.gems, 0));
  /** My row isn't in the top 20: shown under the list. */
  readonly myRowOutside = computed(() => {
    const s = this.state();
    const me = s?.me;
    if (!s || !me || me.status !== 'finished') return false;
    return !s.rows.some((r) => r.userId === this.auth.user()?.id);
  });


  ngOnInit(): void {
    this.timer = setInterval(() => {
      this.now.set(Date.now());
      // A new day began while the screen was open: fetch the new game.
      const s = this.state();
      if (s && s.nextResetAt <= Date.now() && !this.loading()) this.reload();
      // Yesterday's results just became final: show the reward to collect.
      else if (s?.resultsAt && s.resultsAt <= Date.now() && !this.loading()) this.reload();
    }, 1000);
    this.reload();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  reload(): void {
    this.loading.set(true);
    void this.daily.load().then((s) => {
      this.loading.set(false);
      this.error.set(s ? null : translate('dailyGame.loadFailed'));
    });
  }

  back(): void {
    this.router.navigate(['/']);
  }

  start(): void {
    const s = this.state();
    if (!s || this.played() || this.starting()) return;
    this.starting.set(true);
    // The seed is only sent once the attempt is started (one try a day).
    this.api.startDailyChallenge().subscribe({
      next: (c) => {
        this.starting.set(false);
        this.confirming.set(false);
        this.daily.play({ day: c.day, game: c.game, seed: c.seed, size: c.size, picture: c.picture });
      },
      error: (err) => {
        this.starting.set(false);
        this.confirming.set(false);
        this.error.set(errorMessage(err));
        this.reload();
      },
    });
  }

  claim(): void {
    if (this.claiming()) return;
    this.claiming.set(true);
    this.api.claimDailyChallenge().subscribe({
      next: (r) => {
        this.auth.setUser(r.user);
        this.claimed.set(r.claimed);
        this.claiming.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.claiming.set(false);
      },
    });
  }

  gameName(id: string): string {
    return gameInfo(id)?.short ?? id;
  }
}
