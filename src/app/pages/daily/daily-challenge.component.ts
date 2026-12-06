import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, DailyChallengeReward, errorMessage } from '../../core/api/api.service';
import { ART_THEMES } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { DailyChallengeService } from '../../core/services/daily-challenge.service';
import { FaceComponent } from '../../shared/faces/face.component';
import { TranslateOrPipe, TranslatePipe, translate } from '../../core/i18n/i18n.service';

/**
 * "Günün Oyunu": today's randomly chosen game (same board for everyone), one attempt,
 * the day's leaderboard, the reward list and yesterday's rank reward to collect.
 */
@Component({
  selector: 'app-daily-challenge',
  standalone: true,
  imports: [FaceComponent, TranslatePipe, TranslateOrPipe],
  templateUrl: './daily-challenge.component.html',
  styleUrls: ['../game/setup.styles.scss', './daily-challenge.component.scss'],
})
export class DailyChallengeComponent implements OnInit, OnDestroy {
  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly daily = inject(DailyChallengeService);

  readonly state = this.daily.state;
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly confirming = signal(false);
  readonly claiming = signal(false);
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
  readonly resetIn = computed(() => formatTime(Math.max(0, (this.state()?.nextResetAt ?? 0) - this.now())));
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

  readonly medal = (place: number): string => ['🥇', '🥈', '🥉'][place - 1] ?? `${place}`;

  ngOnInit(): void {
    this.timer = setInterval(() => {
      this.now.set(Date.now());
      // A new day began while the screen was open: fetch the new game.
      const s = this.state();
      if (s && s.nextResetAt <= Date.now() && !this.loading()) this.reload();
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
    if (!s || this.played()) return;
    this.confirming.set(false);
    this.daily.play(s);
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
