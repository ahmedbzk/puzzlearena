import { Component, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService, GameId, MatchSummary, PlayerStats } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { GAMES, gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { formatDateTime, formatDuration, medal, tierStyle } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { TranslatePipe } from '../../core/i18n/i18n.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [RouterLink, AvatarComponent, TranslatePipe],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private api = inject(ApiService);
  private router = inject(Router);
  readonly auth = inject(AuthService);

  readonly stats = signal<PlayerStats | null>(null);
  readonly history = signal<MatchSummary[] | null>(null);
  readonly filter = signal<GameId | null>(null);
  readonly jigsawBest = signal<PlayerStats | null>(null);

  readonly games = GAMES;
  readonly modes = GAME_MODES;
  readonly format = formatTime;
  readonly dateTime = formatDateTime;
  readonly duration = formatDuration;
  readonly medal = medal;
  readonly tier = tierStyle;
  readonly gameOf = gameInfo;
  readonly sizeLabel = sizeLabel;

  constructor() {
    effect(
      () => {
        // Re-runs whenever the cached profile changes (login, after a match, a purchase).
        if (!this.auth.user()) return;
        // untracked: the filter must not become a dependency (setFilter loads on its own).
        untracked(() => {
          this.load();
          this.api.stats('jigsaw').subscribe({ next: (s) => this.jigsawBest.set(s) });
        });
      },
      { allowSignalWrites: true },
    );
  }

  setFilter(game: GameId | null): void {
    this.filter.set(game);
    this.load();
  }

  winRate(): number {
    const s = this.stats();
    return s && s.played ? Math.round((s.wins / s.played) * 100) : 0;
  }

  open(m: MatchSummary): void {
    this.router.navigate(['/mac', m.matchId]);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/giris']);
  }

  private loadSeq = 0;

  private load(): void {
    const game = this.filter() ?? undefined;
    // Only the latest request may fill the screen (fast filter clicks can answer out of order).
    const seq = ++this.loadSeq;
    this.history.set(null);
    this.api.stats(game).subscribe({ next: (s) => seq === this.loadSeq && this.stats.set(s) });
    this.api.history(15, game).subscribe({ next: (h) => seq === this.loadSeq && this.history.set(h) });
  }
}
