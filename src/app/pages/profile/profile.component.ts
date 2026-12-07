import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService, GameId, ItemType, MatchSummary, PlayerStats, ShopItem, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { GAMES, gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { formatDateTime, formatDuration, medal, tierStyle } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { tableCss } from '../../shared/table-bg/table-bg.component';
import { TranslatePipe, translateOr } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { LevelBarComponent } from '../../shared/level-bar.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [LevelBarComponent, GameIconComponent, RouterLink, AvatarComponent, FaceComponent, TranslatePipe, IconsPipe],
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

  // ------------------------------------------------------------ owned items ("Eşyalarım")
  readonly owned = signal<ShopItem[] | null>(null);
  readonly itemTab = signal<ItemType>('avatar');
  readonly itemTypes: { id: ItemType; icon: string }[] = [
    { id: 'avatar', icon: 'art/avatars/cosmocat' },
    { id: 'frame', icon: 'art/frames/gold' },
    { id: 'table', icon: 'jigsaw' },
    { id: 'emote', icon: 'art/emotes/laugh' },
  ];
  readonly tabOwned = computed(() => (this.owned() ?? []).filter((i) => i.type === this.itemTab()));
  readonly equipping = signal<string | null>(null);
  readonly itemError = signal<string | null>(null);
  readonly tableCss = tableCss;
  countOwned(type: ItemType): number {
    return (this.owned() ?? []).filter((i) => i.type === type).length;
  }
  itemName(i: ShopItem): string {
    return translateOr('item.' + i.id + '.name', i.name);
  }
  /** Tap an owned item to put it on (emotes are always available, nothing to equip). */
  equip(item: ShopItem): void {
    if (item.type === 'emote' || item.equipped || this.equipping()) return;
    this.equipping.set(item.id);
    this.itemError.set(null);
    this.api.equip(item.id).subscribe({
      next: (user) => {
        this.equipping.set(null);
        // Updating the user re-runs the loader below, which refreshes the equipped marks.
        this.auth.setUser(user);
      },
      error: (err) => {
        this.equipping.set(null);
        this.itemError.set(errorMessage(err));
      },
    });
  }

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
          this.api.shop().subscribe({ next: (items) => this.owned.set(items.filter((i) => i.owned)) });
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
