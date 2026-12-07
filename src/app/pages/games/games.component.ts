import { Component, inject } from '@angular/core';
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
  imports: [TranslatePipe, GameIconComponent, IconsPipe],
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

  readonly learn = toSignal(this.route.queryParamMap.pipe(map((q) => q.get('hedef') === 'egitim')), { initialValue: false });

  choose(game: GameInfo): void {
    // Picking a game to play also makes it the lobby's selected game.
    if (!this.learn()) this.selected.select(game.id);
    this.router.navigate([this.learn() ? '/egitim' : '/oyun', game.id]);
  }
}
