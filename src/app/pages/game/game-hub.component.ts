import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService, GameId, LeaderboardRow, MatchSummary, PlayerStats, RatingRow } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { GameInfo, gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { formatDateTime, formatDuration, medal, tierStyle } from '../../core/tiers';
import { GameGuideComponent } from './game-guide.component';
import { JigsawSetupComponent } from './jigsaw-setup.component';
import { MemorySetupComponent } from './memory-setup.component';

/** play: setup after OYNA · ranking / guide: opened from the lobby. */
export type HubView = 'play' | 'ranking' | 'guide';

/** One game's screen. Which part is shown comes from the route (no tabs). */
@Component({
  selector: 'app-game-hub',
  standalone: true,
  imports: [JigsawSetupComponent, MemorySetupComponent, GameGuideComponent],
  templateUrl: './game-hub.component.html',
  styleUrl: './game-hub.component.scss',
})
export class GameHubComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);

  readonly game = signal<GameInfo | null>(null);
  readonly view = signal<HubView>('play');
  readonly rating = computed(() => {
    const g = this.game();
    return g ? (this.auth.user()?.games[g.id] ?? null) : null;
  });

  readonly ladder = signal<RatingRow[] | null>(null);
  readonly fastest = signal<LeaderboardRow[] | null>(null);
  readonly fastestMode = signal(48);
  readonly recent = signal<MatchSummary[] | null>(null);
  readonly stats = signal<PlayerStats | null>(null);

  readonly modes = GAME_MODES;
  readonly tier = tierStyle;
  readonly medal = medal;
  readonly format = formatTime;
  readonly duration = formatDuration;
  readonly dateTime = formatDateTime;
  readonly sizeLabel = sizeLabel;

  private subs: Subscription[] = [];

  ngOnInit(): void {
    this.subs.push(
      this.route.paramMap.subscribe((p) => {
        const g = gameInfo(p.get('game'));
        if (!g) {
          this.router.navigate(['/']);
          return;
        }
        this.game.set(g);
        this.load(g.id);
      }),
      this.route.data.subscribe((d) => this.view.set((d['view'] as HubView) ?? 'play')),
    );
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  /** From the "coming soon" panel: read that game's rules. */
  openGuide(): void {
    const g = this.game();
    if (g) this.router.navigate(['/egitim', g.id]);
  }

  setFastestMode(mode: number): void {
    this.fastestMode.set(mode);
    const g = this.game();
    if (g) this.loadFastest(g.id);
  }

  winRate(): number {
    const s = this.stats();
    return s && s.played ? Math.round((s.wins / s.played) * 100) : 0;
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  private load(game: GameId): void {
    this.ladder.set(null);
    this.recent.set(null);
    this.stats.set(null);
    this.api.ratingLadder(game, 20).subscribe({ next: (r) => this.ladder.set(r), error: () => this.ladder.set([]) });
    this.api.history(5, game).subscribe({ next: (r) => this.recent.set(r), error: () => this.recent.set([]) });
    this.api.stats(game).subscribe({ next: (s) => this.stats.set(s) });
    this.loadFastest(game);
  }

  private loadFastest(game: GameId): void {
    this.fastest.set(null);
    this.api.leaderboard(game, this.fastestMode(), 10).subscribe({
      next: (r) => this.fastest.set(r),
      error: () => this.fastest.set([]),
    });
  }
}
