import { SudokuSetupComponent } from './sudoku-setup.component';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService, DailyBoard, GameId, LeaderboardRow, PlayerStats, RatingRow, RushBoard } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { GameInfo, SelectedGameService, gameInfo } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { formatDuration, tierStyle } from '../../core/tiers';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameGuideComponent } from './game-guide.component';
import { JigsawSetupComponent } from './jigsaw-setup.component';
import { MemorySetupComponent } from './memory-setup.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';

/** play: the game's lobby (OYNA → game → modes) · ranking / guide: opened from the lobby. */
export type HubView = 'play' | 'ranking' | 'guide';

/** One game's screen. Which part is shown comes from the route (no tabs). */
@Component({
  selector: 'app-game-hub',
  standalone: true,
  imports: [GameIconComponent, FaceComponent, JigsawSetupComponent, MemorySetupComponent, SudokuSetupComponent, GameGuideComponent, TranslatePipe, IconsPipe, MedalComponent],
  templateUrl: './game-hub.component.html',
  styleUrl: './game-hub.component.scss',
})
export class GameHubComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  private selected = inject(SelectedGameService);
  readonly auth = inject(AuthService);
  readonly community = inject(CommunityService);

  readonly game = signal<GameInfo | null>(null);
  readonly view = signal<HubView>('play');
  readonly rating = computed(() => {
    const g = this.game();
    return g ? (this.auth.user()?.games[g.id] ?? null) : null;
  });

  readonly ladder = signal<RatingRow[] | null>(null);
  /** League tab on the ladder: all, or one league (Bronz … Elmas). */
  readonly ladderTier = signal<string>('all');
  readonly ladderTiers = ['all', 'Bronz', 'Gümüş', 'Altın', 'Platin', 'Elmas'];
  private loadingLadder?: Subscription;
  setLadderTier(t: string): void {
    const game = this.game()?.id as GameId | undefined;
    this.ladderTier.set(t);
    if (!game) return;
    this.loadingLadder?.unsubscribe();
    this.ladder.set(null);
    this.loadingLadder = this.api.ratingLadder(game, t === 'all' ? 20 : 50, t === 'all' ? undefined : t).subscribe({ next: (r) => this.ladder.set(r), error: () => this.ladder.set([]) });
  }
  readonly fastest = signal<LeaderboardRow[] | null>(null);
  readonly fastestMode = signal(48);
  readonly stats = signal<PlayerStats | null>(null);
  readonly dailyBoard = signal<DailyBoard | null>(null);
  readonly rushBoard = signal<RushBoard | null>(null);
  readonly rushPeriod = signal<'all' | 'week'>('week');

  readonly modes = GAME_MODES;
  readonly tier = tierStyle;
  readonly format = formatTime;
  readonly duration = formatDuration;

  private subs: Subscription[] = [];

  ngOnInit(): void {
    this.subs.push(
      this.route.paramMap.subscribe((p) => {
        const g = gameInfo(p.get('game'));
        if (!g) {
          this.router.navigate(['/']);
          return;
        }
        // Playing starts on OYNA now: bots and rush are set up on their mode screen (no second lobby).
        if (this.route.snapshot.data['view'] === 'play' && g.available) {
          const tur = this.route.snapshot.queryParamMap.get('tur');
          this.selected.select(g.id);
          void this.router.navigate(tur === 'bots' || tur === 'rush' ? ['/oyna', tur] : ['/oyna'], { replaceUrl: true });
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
    this.loading?.unsubscribe();
    this.loadingFastest?.unsubscribe();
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

  setRushPeriod(p: 'all' | 'week'): void {
    this.rushPeriod.set(p);
    this.loadRush();
  }

  private loadRush(): void {
    this.api.rushBoard('jigsaw', this.rushPeriod(), 15).subscribe({ next: (r) => this.rushBoard.set(r), error: () => undefined });
  }

  winRate(): number {
    const s = this.stats();
    return s && s.played ? Math.round((s.wins / s.played) * 100) : 0;
  }

  /** Requests for the game on screen; switching games cancels them so old answers can't land. */
  private loading?: Subscription;
  private loadingFastest?: Subscription;

  private load(game: GameId): void {
    this.loading?.unsubscribe();
    this.loading = new Subscription();
    this.ladder.set(null);
    this.stats.set(null);
    this.loading.add(
      this.api.ratingLadder(game, this.ladderTier() === 'all' ? 20 : 50, this.ladderTier() === 'all' ? undefined : this.ladderTier()).subscribe({ next: (r) => this.ladder.set(r), error: () => this.ladder.set([]) }),
    );
    this.loading.add(this.api.stats(game).subscribe({ next: (s) => this.stats.set(s) }));
    this.dailyBoard.set(null);
    this.rushBoard.set(null);
    if (game === 'jigsaw') {
      this.loading.add(this.api.dailyBoard(game, 15).subscribe({ next: (d) => this.dailyBoard.set(d), error: () => undefined }));
      this.loadRush();
    }
    this.loadFastest(game, true);
  }

  /** auto: opening the page, so move on to a size that has times if this one has none. */
  private loadFastest(game: GameId, auto = false, tried = 0): void {
    this.loadingFastest?.unsubscribe();
    this.fastest.set(null);
    // The fastest-times panel is only shown for the puzzle.
    if (game !== 'jigsaw') return;
    this.loadingFastest = this.api.leaderboard(game, this.fastestMode(), 10).subscribe({
      next: (r) => {
        if (auto && !r.length && tried + 1 < this.modes.length) {
          const i = this.modes.findIndex((m) => m.pieces === this.fastestMode());
          this.fastestMode.set(this.modes[(i + 1) % this.modes.length].pieces);
          this.loadFastest(game, true, tried + 1);
          return;
        }
        this.fastest.set(r);
      },
      error: () => this.fastest.set([]),
    });
  }
}
