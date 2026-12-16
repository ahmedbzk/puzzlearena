import { Component, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/api/api.service';
import { QuickMatchDialogComponent } from '../../shared/quick-match/quick-match-dialog.component';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { GAMES, GameInfo, SelectedGameService } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { tierStyle } from '../../core/tiers';

/**
 * "Which game?" screen. Opened from the lobby's Oyna button (goes to the game)
 * or Eğitim button (?hedef=egitim, goes to that game's guide).
 */
@Component({
  selector: 'app-games',
  standalone: true,
  imports: [TranslatePipe, GameIconComponent, IconsPipe, QuickMatchDialogComponent],
  templateUrl: './games.component.html',
  styleUrl: './games.component.scss',
})
export class GamesComponent {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly selected = inject(SelectedGameService);
  readonly games = GAMES;
  readonly tier = tierStyle;

  readonly quickOpen = signal(false);
  /** Open rooms of every game (shown on the Oyun Odaları button). */
  readonly roomCount = signal(0);
  private http = inject(HttpClient);

  constructor() {
    // Playing starts on the OYNA screen; this page is only the "which game to learn?" list now.
    if (this.route.snapshot.queryParamMap.get('hedef') !== 'egitim') {
      void this.router.navigate(['/oyna'], { replaceUrl: true });
    }
    const load = () => this.http.get<{ rooms: { full: boolean }[] }>(`${API_URL}/arena/rooms`).subscribe({ next: (r) => this.roomCount.set(r.rooms.filter((x) => !x.full).length), error: () => undefined });
    load();
    const t = setInterval(load, 10000);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  openRooms(): void {
    void this.router.navigate(['/odalar']);
  }

  readonly learn = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('hedef') === 'egitim')), { initialValue: false });

  choose(game: GameInfo): void {
    // Picking a game to play also makes it the lobby's selected game.
    if (!this.learn()) this.selected.select(game.id);
    this.router.navigate([this.learn() ? '/egitim' : '/oyun', game.id]);
  }
}
