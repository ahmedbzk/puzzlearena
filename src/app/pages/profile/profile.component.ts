import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MyClanTagComponent } from '../../shared/clan/my-clan-tag.component';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, GameId, ItemType, MatchSummary, PlayerStats, ShopItem, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { GAMES, gameInfo, sizeLabel } from '../../core/games';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { GAME_MODES } from '../../core/services/game-setup.service';
import { formatDateTime, formatDuration, tierStyle } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { tableCss } from '../../shared/table-bg/table-bg.component';
import { TranslatePipe, translateOr } from '../../core/i18n/i18n.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { LevelBarComponent } from '../../shared/level-bar.component';
import { MedalComponent } from '../../shared/medal.component';
import { AccountPanelComponent } from '../../shared/account/account-panel.component';

/** Profile tabs (the id is also the ?sekme= value, so the bell can open the account tab). */
export type ProfileTab = 'genel' | 'maclar' | 'esyalar' | 'hesap';
const TABS: { id: ProfileTab; icon: string; label: string }[] = [
  { id: 'genel', icon: 'profile', label: 'profile.tab.overview' },
  { id: 'maclar', icon: 'scroll', label: 'profile.tab.matches' },
  { id: 'esyalar', icon: 'items', label: 'profile.tab.items' },
  { id: 'hesap', icon: 'account', label: 'comm.account' },
];

/** Sizes shown on the profile records (jigsaw: pieces, sudoku: level, memory: cards). */
const RECORD_SIZES: Record<string, number[]> = {
  jigsaw: GAME_MODES.map((m) => m.pieces),
  sudoku: [35, 45, 52],
  memory: [16, 24, 36, 64],
};

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [MyClanTagComponent, LevelBarComponent, GameIconComponent, RouterLink, AvatarComponent, FaceComponent, TranslatePipe, IconsPipe, MedalComponent, AccountPanelComponent],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent {
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  readonly tabs = TABS;
  readonly tab = signal<ProfileTab>('genel');
  readonly auth = inject(AuthService);
  readonly community = inject(CommunityService);
  /** Player being unblocked (button busy). */
  readonly unblocking = signal<number | null>(null);

  unblock(id: number): void {
    this.unblocking.set(id);
    this.community.unblock(id).subscribe({ next: () => this.unblocking.set(null), error: () => this.unblocking.set(null) });
  }

  readonly stats = signal<PlayerStats | null>(null);
  readonly history = signal<MatchSummary[] | null>(null);
  readonly filter = signal<GameId | null>(null);
  /** Best times of every game, keyed "game:size". */
  readonly allBest = signal<PlayerStats | null>(null);
  /** Records per game: every size a race can be played at. */
  readonly recordGames = computed(() => {
    const best = this.allBest()?.bestByMode ?? {};
    return GAMES.map((g) => ({
      id: g.id,
      sizes: (RECORD_SIZES[g.id] ?? []).map((n) => ({ n, label: g.id === 'jigsaw' ? String(n) : sizeLabel(g.id, n), ms: best[`${g.id}:${n}`] ?? null })),
    }));
  });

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
  readonly tier = tierStyle;
  readonly gameOf = gameInfo;
  readonly sizeLabel = sizeLabel;

  constructor() {
    this.route.queryParamMap.subscribe((q) => {
      const t = q.get('sekme') as ProfileTab | null;
      this.tab.set(TABS.some((x) => x.id === t) ? (t as ProfileTab) : 'genel');
    });
    effect(
      () => {
        // Re-runs whenever the cached profile changes (login, after a match, a purchase).
        if (!this.auth.user()) return;
        // untracked: the filter must not become a dependency (setFilter loads on its own).
        untracked(() => {
          this.load();
          this.api.stats().subscribe({ next: (s) => this.allBest.set(s) });
          this.api.shop().subscribe({ next: (items) => this.owned.set(items.filter((i) => i.owned)) });
        });
      },
      { allowSignalWrites: true },
    );
  }

  setTab(t: ProfileTab): void {
    void this.router.navigate([], { queryParams: { sekme: t === 'genel' ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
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
