import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/api/api.service';
import { Router } from '@angular/router';
import type { RoomSettings } from '../../core/arena/arena-client.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { ModeCard, OnlineGame, PlayMode, isPartyMode, modeCard, pieceOptions, costsEnergy } from '../../core/play-modes';
import { AuthService } from '../../core/services/auth.service';
import { EnergyService } from '../../core/services/energy.service';
import { GameSetupService } from '../../core/services/game-setup.service';
import { GameIconComponent } from '../../shared/game-icon.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { RoomSettingsFormComponent } from '../../shared/room-settings-form.component';

/** One lobby in the open rooms list (server: ArenaService.listRooms). */
export interface OpenRoom {
  code: string;
  name: string;
  game: string;
  party: string;
  mode: number;
  variant: string;
  host: { name: string; avatar: string };
  players: number;
  humans: number;
  maxPlayers: number;
  locked: boolean;
  full: boolean;
  createdAt: number;
}

/** Default size per game (jigsaw pieces, sudoku empty cells, memory cards). */
const DEFAULT_SIZE: Record<OnlineGame, number> = { jigsaw: 48, sudoku: 35, memory: 16 };

/** Cards whose text differs for sudoku / memory, with their tag icons. */
const GAME_CARD_ART: Partial<Record<PlayMode, (g: OnlineGame) => string[]>> = {
  bots: (g) => [g, 'bulb'],
  duel: (g) => ['swords', g],
  rush: () => ['hourglass', 'art/emotes/fire'],
};

/**
 * Step 1 of every game: pick how to play. Same cards for puzzle, sudoku and memory.
 *  - Hızlı Maç: straight into matchmaking (Normal or Dereceli; ranked never has bots)
 *  - Düello / Eleme: a party lobby on the server (friends can join with its code)
 *  - Özel Oda: settings and an optional password first, then the room
 *  - Botlara Karşı / Hız Modu: handed back to the game's own screen (`local`)
 */
@Component({
  selector: 'app-mode-picker',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, NoEmojiPipe, RoomSettingsFormComponent, FaceComponent],
  templateUrl: './mode-picker.component.html',
  styleUrls: ['./setup.styles.scss', './mode-picker.component.scss'],
})
export class ModePickerComponent {
  readonly game = input<OnlineGame>('jigsaw');
  /** Bots / rush: the game's own lobby takes over. */
  readonly local = output<PlayMode>();

  private router = inject(Router);
  private energy = inject(EnergyService);
  readonly setup = inject(GameSetupService);
  readonly live = inject(LiveService);
  readonly auth = inject(AuthService);

  private readonly allModes: PlayMode[] = ['bots', 'quick', 'duel', 'royale', 'rush', 'private', 'teams'];
  get playModes() {
    return this.allModes.filter((m) => this.live.isModeOpen(m === 'quick' && this.ranked() ? 'ranked' : m)).map((m) => this.card(m));
  }

  /** Sudoku and memory have no pictures or sabotage: some cards read differently there. */
  private card(id: PlayMode): ModeCard {
    const c = modeCard(id);
    const g = this.game();
    if (g === 'jigsaw' || !GAME_CARD_ART[id]) return c;
    const k = `playMode.${id}.${g}`;
    return { ...c, text: translate(k + '.text'), tags: [translate(k + '.tag1'), translate(k + '.tag2')], tagArt: GAME_CARD_ART[id]!(g) };
  }

  readonly step = signal<'modes' | 'private'>('modes');
  /** OYNA opens with Botlar picked (practice, no energy); another card is one tap away. */
  readonly playMode = signal<PlayMode>('bots');
  readonly joinOpen = signal(false);
  readonly joinCode = signal('');

  // ---- quick match: Normal / Dereceli and the size
  readonly ranked = signal(false);
  readonly quickSize = signal(48);
  readonly quickSizes = computed(() => pieceOptions(this.ranked() ? 'ranked' : 'quick', this.game()));
  private info = computed(() => this.auth.user()?.games[this.game()]);
  readonly rankedLocked = computed(() => !this.info()?.rankedUnlocked);
  readonly rankedPlayed = computed(() => this.info()?.unrankedPlayed ?? 0);
  readonly rankedRequired = computed(() => this.info()?.unrankedRequired ?? 3);

  // ---- private room being made
  readonly roomDraft = signal<RoomSettings>({ party: 'private', mode: 48, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
  readonly passOn = signal(false);
  readonly roomPass = signal('');
  readonly roomName = signal('');
  /** The room being made is a 2v2 team match. */
  readonly makingTeams = computed(() => this.roomDraft().party === 'teams');

  // ---- open rooms (OYNA → Açık Odalar): lobbies anyone can see, refreshed while this screen is open
  private http = inject(HttpClient);
  readonly rooms = signal<OpenRoom[] | null>(null);
  private roomsTimer: ReturnType<typeof setInterval> | null = null;
  loadRooms(): void {
    this.http.get<{ rooms: OpenRoom[] }>(`${API_URL}/arena/rooms`, { params: { game: this.game() } }).subscribe({
      next: (r) => this.rooms.set(r.rooms),
      error: () => this.rooms.set(this.rooms() ?? []),
    });
  }
  roomTitle(r: OpenRoom): string {
    return r.name?.trim() || translate('hub.roomOf', { name: r.host.name });
  }
  roomMode(r: OpenRoom): string {
    return modeCard(r.party as PlayMode).name;
  }
  roomSize(r: OpenRoom): string {
    const size = pieceOptions(r.party as PlayMode, this.game()).find((o) => o.pieces === r.mode);
    if (this.game() === 'jigsaw') return translate('arena.pieces', { n: r.mode });
    return size?.name ?? String(r.mode);
  }
  openRoomCard(r: OpenRoom): void {
    if (r.full) return;
    this.router.navigate(['/arena'], { queryParams: { kind: 'private', game: this.game(), code: r.code } });
  }

  constructor() {
    effect(() => {
      this.game();
      const on = this.step() === 'modes';
      untracked(() => {
        if (this.roomsTimer) clearInterval(this.roomsTimer);
        this.roomsTimer = null;
        if (!on) return;
        this.loadRooms();
        this.roomsTimer = setInterval(() => this.loadRooms(), 5000);
      });
    });
    inject(DestroyRef).onDestroy(() => this.roomsTimer && clearInterval(this.roomsTimer));
    // Botlar closed from the panel: start on the first open card instead.
    effect(() => {
      const open = this.playModes.map((m) => m.id);
      if (open.length && !open.includes(this.playMode())) untracked(() => this.playMode.set(open[0]));
    });
    // A new game: its own default sizes.
    effect(() => {
      const g = this.game();
      untracked(() => {
        this.quickSize.set(DEFAULT_SIZE[g]);
        this.roomDraft.update((d) => ({ ...d, mode: DEFAULT_SIZE[g], variant: 'classic', sabotage: false, picture: 'random' }));
      });
    });
  }

  readonly sizeLabel = computed(() => translate(this.game() === 'sudoku' ? 'hub.difficulty' : this.game() === 'memory' ? 'hub.deck' : 'arena.pieceCount'));

  /** Hızlı Maç clicked: a choice screen asks Normal or Dereceli, then the size, then finds a match. */
  readonly askQuick = signal(false);
  readonly quickStep = signal<1 | 2>(1);
  /** Step 2 question: pieces, cards or difficulty. */
  readonly sizeQuestion = computed(() => translate('hub.quickSizeQ.' + this.game()));

  selectPlayMode(mode: PlayMode): void {
    this.playMode.set(mode);
    if (mode === 'quick') {
      this.quickStep.set(1);
      this.askQuick.set(true);
    }
  }

  /** From the choice screen. A locked Dereceli stays closed (the card says why). */
  pickQuick(ranked: boolean): void {
    if (ranked && this.rankedLocked()) return;
    this.setRanked(ranked);
    this.quickStep.set(2);
  }

  /** Step 2: the size is picked, straight into matchmaking. */
  findQuick(): void {
    this.askQuick.set(false);
    void this.quickMatch();
  }

  setRanked(on: boolean): void {
    if (on && this.rankedLocked()) return;
    this.ranked.set(on);
    const sizes = this.quickSizes().map((s) => s.pieces);
    if (!sizes.includes(this.quickSize())) this.quickSize.set(sizes.includes(DEFAULT_SIZE[this.game()]) ? DEFAULT_SIZE[this.game()] : sizes[0]);
  }

  exit(): void {
    this.router.navigate(['/oyunlar']);
  }

  backToModes(): void {
    this.step.set('modes');
  }

  async next(): Promise<void> {
    const mode = this.playMode();
    if (mode === 'quick') return this.quickMatch();
    if (mode === 'private' || mode === 'teams') {
      this.patchDraft({ party: mode, maxPlayers: 4 });
      this.step.set('private');
      return;
    }
    if (isPartyMode(mode)) return this.openRoom(mode);
    this.local.emit(mode);
  }

  /** Hızlı Maç: no lobby, straight into the queue (real players first, 1-2 bots if nobody comes; ranked: humans only). */
  private async quickMatch(): Promise<void> {
    if (!(await this.energy.gate())) return;
    this.router.navigate(['/arena'], {
      queryParams: { kind: this.ranked() ? 'ranked' : 'quick', game: this.game(), mode: this.quickSize(), variant: 'classic', players: 4 },
    });
  }

  /** Düello / Eleme: a party lobby on the server. */
  readonly costsEnergy = costsEnergy;

  private async openRoom(party: PlayMode): Promise<void> {
    // No energy left: buy more, or play as practice (no XP/gold).
    if (costsEnergy(party) && !(await this.energy.gate())) return;
    const params: Record<string, string | number> = { kind: 'private', party, game: this.game(), variant: 'classic' };
    const sizes = pieceOptions(party, this.game());
    if (sizes.length) params['mode'] = sizes.some((s) => s.pieces === DEFAULT_SIZE[this.game()]) ? DEFAULT_SIZE[this.game()] : sizes[0].pieces;
    this.router.navigate(['/arena'], { queryParams: params });
  }

  joinRoom(): void {
    const code = this.joinCode().trim().toUpperCase();
    if (code.length < 4) return;
    this.router.navigate(['/arena'], { queryParams: { kind: 'private', game: this.game(), code } });
  }

  readonly picError = signal(false);
  /** Own picture for the private room: kept here until the room exists, then sent to it. */
  async uploadPicture(file: File): Promise<void> {
    this.picError.set(false);
    try {
      await this.setup.loadCustomImage(file);
      this.patchDraft({ picture: 'custom' });
    } catch {
      this.picError.set(true);
    }
  }

  patchDraft(patch: Partial<RoomSettings>): void {
    this.roomDraft.update((d) => ({ ...d, ...patch }));
  }

  /** Make the private room with the chosen settings (the password goes through the setup service). */
  createPrivate(): void {
    const pass = this.passOn() ? this.roomPass().trim() : '';
    if (this.passOn() && !pass) return;
    const d = this.roomDraft();
    this.setup.roomPassword = pass || null;
    const name = this.roomName().trim();
    this.router.navigate(['/arena'], {
      queryParams: { kind: 'private', party: d.party, game: this.game(), ...(name ? { name } : {}), mode: d.mode, variant: d.variant, picture: d.picture, sabotage: d.sabotage ? 1 : 0, players: d.maxPlayers },
    });
  }
}
