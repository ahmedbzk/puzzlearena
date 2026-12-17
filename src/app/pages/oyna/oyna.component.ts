import { PageTurnService } from './page-turn.service';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { API_URL, ApiService, QuickPrefs } from '../../core/api/api.service';
import { GAMES, SelectedGameService, sizeLabel } from '../../core/games';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { OnlineGame, PlayMode, costsEnergy, modeCard, pieceOptions } from '../../core/play-modes';
import { DEFAULT_SIZE, OTHER_MODES, OtherMode } from './play-launcher.service';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService } from '../../core/services/energy.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { CreateRoomDialogComponent } from '../rooms/create-room-dialog.component';
import { useNavBack } from '../../shared/nav-back.service';


/**
 * OYNA: the one screen behind the lobby's big button. Three ways to play, no game asked first:
 *  1. Hızlı Maç: every ticked game is searched at once (all ticked = "any game"), first match wins.
 *  2. Modlar: Düello, Eleme, Hız Modu, Botlara Karşı; each opens its own screen (/oyna/:mode).
 *  3. Oda: make a room or browse the open ones (joining by code lives on the rooms page).
 * A new game only adds one more tile here; the flow stays the same.
 */
@Component({
  selector: 'app-oyna',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, CreateRoomDialogComponent],
  templateUrl: './oyna.component.html',
  styleUrls: ['../game/setup.styles.scss', '../../shared/quick-match/quick-match-dialog.component.scss', './oyna.component.scss'],
})
export class OynaComponent {
  readonly auth = inject(AuthService);
  readonly live = inject(LiveService);
  private router = inject(Router);
  private turn = inject(PageTurnService);
  private energy = inject(EnergyService);
  private selected = inject(SelectedGameService);
  private api = inject(ApiService);
  private http = inject(HttpClient);

  /** Games that can be played now (built and not closed from the panel). */
  readonly games = computed(() => GAMES.filter((g) => g.available && this.live.isGameOpen(g.id)));

  // ------------------------------------------------------------ quick match
  readonly picked = signal<OnlineGame[]>([]);
  readonly ranked = signal(false);
  private readonly sizes = signal<Partial<Record<OnlineGame, number>>>({});
  /** The game whose size window is open. */
  readonly sizeFor = signal<OnlineGame | null>(null);
  private prefsLoaded = false;

  rankedOk(id: OnlineGame): boolean {
    return !!this.auth.user()?.games?.[id]?.rankedUnlocked;
  }
  rankedProgress(id: OnlineGame): string {
    const g = this.auth.user()?.games?.[id];
    return `${g?.unrankedPlayed ?? 0}/${g?.unrankedRequired ?? 3}`;
  }
  /** Dereceli can be switched on when it is open and at least one game has it unlocked. */
  readonly rankedAvailable = computed(() => this.live.isModeOpen('ranked') && this.games().some((g) => this.rankedOk(g.id as OnlineGame)));

  /** The games the search will really use (Dereceli leaves out the still-locked ones). */
  readonly searchList = computed(() => this.picked().filter((id) => this.games().some((g) => g.id === id) && (!this.ranked() || this.rankedOk(id))));
  readonly allPicked = computed(() => this.games().every((g) => this.picked().includes(g.id as OnlineGame)));

  sizeOptions(id: OnlineGame) {
    return pieceOptions(this.ranked() ? 'ranked' : 'quick', id);
  }
  /** The game's size: the one saved, if this mode offers it, otherwise the default. */
  sizeOf(id: OnlineGame): number {
    const list = this.sizeOptions(id).map((s) => s.pieces);
    const want = this.sizes()[id] ?? DEFAULT_SIZE[id];
    return list.includes(want) ? want : list.includes(DEFAULT_SIZE[id]) ? DEFAULT_SIZE[id] : list[0];
  }
  sizeText(id: OnlineGame): string {
    return sizeLabel(id, this.sizeOf(id));
  }
  sizeQuestion(id: OnlineGame): string {
    return translate('hub.quickSizeQ.' + id);
  }

  isLocked(id: OnlineGame): boolean {
    return this.ranked() && !this.rankedOk(id);
  }
  isOn(id: OnlineGame): boolean {
    return this.picked().includes(id) && !this.isLocked(id);
  }

  toggle(id: OnlineGame): void {
    if (this.ranked() && !this.rankedOk(id)) return;
    this.picked.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
    this.persist();
  }
  pickAll(): void {
    this.picked.set(this.games().map((g) => g.id as OnlineGame));
    this.persist();
  }
  setRanked(on: boolean): void {
    if (on && !this.rankedAvailable()) return;
    if (!on && !this.live.isModeOpen('quick')) return;
    this.ranked.set(on);
    this.persist();
  }
  openSize(id: OnlineGame, e: Event): void {
    e.stopPropagation();
    this.sizeFor.set(id);
  }
  setSize(id: OnlineGame, size: number): void {
    this.sizes.update((s) => ({ ...s, [id]: size }));
    this.sizeFor.set(null);
    this.persist();
  }

  private persist(): void {
    if (!this.prefsLoaded) return;
    const cfg: QuickPrefs['cfg'] = {};
    for (const g of this.games()) {
      const id = g.id as OnlineGame;
      cfg[id] = { ranked: this.ranked(), size: this.sizeOf(id) };
    }
    this.api.saveQuickPrefs({ games: this.picked(), cfg }).subscribe({ error: () => undefined });
  }

  async findMatch(): Promise<void> {
    const list = this.searchList();
    if (!list.length) return;
    if (!(await this.energy.gate())) return;
    this.persist();
    this.selected.select(list[0]);
    const kind = this.ranked() ? 'ranked' : 'quick';
    if (list.length === 1) {
      void this.router.navigate(['/arena'], { queryParams: { kind, game: list[0], mode: this.sizeOf(list[0]), variant: 'classic', players: 4 } });
      return;
    }
    const multi = list.map((id) => `${id}.${kind}.${this.sizeOf(id)}`).join(',');
    void this.router.navigate(['/arena'], { queryParams: { kind: 'quick', multi, variant: 'classic', players: 4 } });
  }

  // ------------------------------------------------------------ rooms
  readonly creating = signal(false);
  readonly roomCount = signal(0);

  openRooms(): void {
    void this.router.navigate(['/odalar']);
  }

  // ------------------------------------------------------------ other modes
  readonly otherModes = computed(() => OTHER_MODES.filter((m) => this.live.isModeOpen(m)).map((m) => modeCard(m)));
  readonly costsEnergy = costsEnergy;

  /** Each mode has its own screen: which game, how it works, and the start button. */
  pickMode(m: PlayMode): void {
    this.turn.go(['/oyna', m as OtherMode]);
  }

  /** Little sudoku board drawn on the card: digits, '' empty, '*' picked, '#' cursor, '!' wrong. */
  readonly sudokuCells = ['3', '', '1', '', '', '*', '', '2', '4', '', '#', '3', '', '2', '', '!'];

  /** "Puzzle + Sudoku" on the big button. */
  readonly searchNames = computed(() => {
    const names = this.searchList().map((id) => this.games().find((g) => g.id === id)?.short ?? id);
    return names.length === this.games().length && names.length > 2 ? translate('oyna.anyGame') : names.join(' + ');
  });

  back(): void {
    void this.router.navigate(['/']);
  }

  constructor() {
    useNavBack(() => this.back());
    this.api.quickPrefs().subscribe({
      next: (p) => this.applyPrefs(p),
      error: () => this.applyPrefs({ games: [], cfg: {} }),
    });
    const load = () =>
      this.http.get<{ rooms: { full: boolean }[] }>(`${API_URL}/arena/rooms`).subscribe({ next: (r) => this.roomCount.set(r.rooms.filter((x) => !x.full).length), error: () => undefined });
    load();
    const t = setInterval(load, 8000);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  /** Saved choices; a first visit ticks every game ("any game"). */
  private applyPrefs(p: QuickPrefs): void {
    const open = this.games().map((g) => g.id as OnlineGame);
    const saved = (p.games as OnlineGame[]).filter((g) => open.includes(g));
    this.picked.set(saved.length ? saved : open);
    const sizes: Partial<Record<OnlineGame, number>> = {};
    let ranked = false;
    for (const id of open) {
      const c = p.cfg[id];
      if (!c) continue;
      sizes[id] = c.size;
      if (c.ranked && saved.includes(id)) ranked = true;
    }
    this.sizes.set(sizes);
    this.ranked.set((ranked && this.rankedAvailable()) || !this.live.isModeOpen('quick'));
    this.prefsLoaded = true;
  }
}
