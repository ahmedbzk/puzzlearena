import { RoomSettingsFormComponent } from '../../shared/room-settings-form.component';
import type { RoomSettings } from '../../core/arena/arena-client.service';
import { botLook } from '../../core/race/bot-looks';
import { AvatarComponent } from '../../shared/avatar.component';
import { EnergyService } from '../../core/services/energy.service';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, DailyBoard, RushBoard, Variant } from '../../core/api/api.service';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { AuthService } from '../../core/services/auth.service';
import { GAME_MODES, GameMode, GameSetupService } from '../../core/services/game-setup.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { BotRace } from '../../core/race/bot-race';
import { LiveService } from '../../core/live/live.service';
import { BOT_LEVELS, BotLevel, PLAYER_OPTIONS, PLAY_MODES, PlayMode, SEATS_NOTE, botLevel, isPartyMode, modeCard, pieceOptions } from '../../core/play-modes';
import { PartyBgComponent } from '../../shared/party-bg';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';

export { PLAY_MODES } from '../../core/play-modes';
export type { PlayMode } from '../../core/play-modes';

/** One seat in the local lobby. */
interface Seat {
  key: string;
  kind: 'me' | 'bot' | 'add';
  name: string;
  avatar?: string;
  color?: string;
}

interface ThemeCard {
  id: ArtThemeId;
  name: string;
  description: string;
  preview: string;
}

type Pop = 'mode' | 'pieces' | 'rules' | 'picture' | null;

const byId = (...ids: PlayMode[]) => ids.map(modeCard);

/**
 * Puzzle's own lobby, in two steps: the game type cards, then a lobby.
 * Bots, daily and rush use the local lobby here; every other mode opens a room
 * lobby on the server (arena), which friends can join with its code.
 */
@Component({
  selector: 'app-jigsaw-setup',
  standalone: true,
  imports: [RoomSettingsFormComponent, GameIconComponent, AvatarComponent, FaceComponent, PartyBgComponent, TranslatePipe, NoEmojiPipe, IconsPipe],
  templateUrl: './jigsaw-setup.component.html',
  styleUrls: ['./setup.styles.scss', './jigsaw-setup.component.scss'],
})
export class JigsawSetupComponent implements OnInit {
  readonly live = inject(LiveService);
  private energy = inject(EnergyService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly setup = inject(GameSetupService);

  /** Game types, left to right. */
  /** Lobby tabs: local modes first, then the online ones (they open a room). */
  private readonly allTabModes = byId('bots', 'rush', 'quick', 'ranked', 'duel', 'royale', 'private');
  /** Modes switched off in the admin panel are left out. */
  get tabModes() {
    return this.allTabModes.filter((m) => this.live.isModeOpen(m.id));
  }
  readonly botLevels = BOT_LEVELS;
  /** Difficulty of each bot (index = bot order in the lobby). */
  readonly levels = signal<BotLevel[]>(['normal', 'normal', 'normal']);
  /** Difficulty of the next bot added. */
  readonly newBotLevel = signal<BotLevel>('normal');
  readonly levelInfo = botLevel;
  readonly look = botLook;
  setLevel(i: number, level: BotLevel): void {
    const next = [...this.levels()];
    next[i] = level;
    this.levels.set(next);
  }
  addBot(): void {
    if (this.players() >= 4) return;
    this.setLevel(this.players() - 1, this.newBotLevel());
    this.players.set(this.players() + 1);
  }
  removeBot(i: number): void {
    if (this.players() <= 2) return;
    const next = this.levels().filter((_, k) => k !== i);
    next.push('normal');
    this.levels.set(next);
    this.players.set(this.players() - 1);
  }
  private readonly allPlayModes = byId('bots', 'quick', 'ranked', 'duel', 'royale', 'rush', 'private');
  get playModes() {
    return this.allPlayModes.filter((m) => this.live.isModeOpen(m.id));
  }
  readonly step = signal<'modes' | 'options' | 'private'>('modes');
  /** Private room being made: its settings and optional password. */
  readonly roomDraft = signal<RoomSettings>({ party: 'private', mode: 48, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
  readonly passOn = signal(false);
  readonly roomPass = signal('');
  readonly pop = signal<Pop>(null);
  readonly playMode = signal<PlayMode>('bots');
  readonly card = computed(() => modeCard(this.playMode()));
  readonly themes = signal<ThemeCard[]>([]);
  readonly previewSeed = signal(randomSeed());
  readonly selectedMode = signal<GameMode>(GAME_MODES[1]);
  readonly selectedPicture = signal<ArtThemeId | 'custom'>('sunset');
  readonly variant = signal<Variant>('classic');
  /** Bots lobby: you + rivals. */
  readonly players = signal(4);
  readonly joinCode = signal('');
  readonly joinOpen = signal(false);
  readonly daily = signal<DailyBoard | null>(null);
  readonly rush = signal<RushBoard | null>(null);
  /** i18n key of the upload error, if any. */
  readonly fileError = signal<string | null>(null);
  readonly format = formatTime;

  readonly rankedPlayed = computed(() => this.auth.user()?.games.jigsaw.unrankedPlayed ?? 0);
  readonly rankedRequired = computed(() => this.auth.user()?.games.jigsaw.unrankedRequired ?? 3);
  readonly rankedLocked = computed(() => !this.auth.user()?.games.jigsaw.rankedUnlocked);

  readonly playerOptions = computed(() => PLAYER_OPTIONS[this.playMode()]);
  readonly sizes = computed(() => pieceOptions(this.playMode()));
  readonly showPictures = computed(() => this.playMode() === 'bots');
  readonly showVariant = computed(() => this.playMode() === 'bots' || this.playMode() === 'rush');

  /** Seats: you and the bots you will race (same names as in the match). */
  readonly seats = computed<Seat[]>(() => {
    const me: Seat = { key: 'me', kind: 'me', name: '' };
    if (this.playMode() !== 'bots') return [me];
    const bots = new BotRace(this.previewSeed(), 10, this.players() - 1).racers.map<Seat>((r) => ({
      key: r.id,
      kind: 'bot',
      name: r.name,
      avatar: r.avatar,
      color: r.color,
    }));
    const seats = [me, ...bots];
    if (this.players() < 4) seats.push({ key: 'add', kind: 'add', name: '' });
    return seats;
  });
  readonly seatsFilled = computed(() => this.seats().filter((s) => s.kind !== 'add').length);
  readonly seatsNote = computed(() => SEATS_NOTE[this.playMode()]);

  readonly canStart = computed(() => (this.selectedPicture() === 'custom' && this.playMode() === 'bots' ? !!this.setup.customImage() : true));
  readonly pictureLabel = computed(() => {
    const id = this.selectedPicture();
    return id === 'custom' ? translate('play.customPicture') : (ART_THEMES.find((t) => t.id === id)?.name ?? '');
  });
  readonly picturePreview = computed(() => {
    const id = this.selectedPicture();
    return id === 'custom' ? this.setup.customImageUrl() : (this.themes().find((t) => t.id === id)?.preview ?? null);
  });
  readonly startIcon = computed(() => (this.playMode() === 'daily' ? 'calendar' : this.playMode() === 'rush' ? 'hourglass' : null));
  readonly startLabel = computed(() => {
    switch (this.playMode()) {
      case 'daily':
        return translate('hub.start');
      case 'rush':
        return translate('hub.start');
      default:
        return translate('hub.startRace');
    }
  });

  ngOnInit(): void {
    this.renderPreviews();
    this.api.dailyBoard('jigsaw', 5).subscribe({ next: (d) => this.daily.set(d), error: () => undefined });
    this.api.rushBoard('jigsaw', 'all', 5).subscribe({ next: (r) => this.rush.set(r), error: () => undefined });
    // Coming back from a room lobby with a local mode picked there: open that lobby straight away.
    const tur = this.route.snapshot.queryParamMap.get('tur') as PlayMode | null;
    if (tur && PLAY_MODES.some((m) => m.id === tur) && !isPartyMode(tur)) {
      this.selectPlayMode(tur);
      this.step.set('options');
    }
  }

  backToModes(): void {
    this.pop.set(null);
    this.step.set('modes');
  }

  /** Back to the game list. */
  exit(): void {
    this.router.navigate(['/oyunlar']);
  }

  /**
   * Continue from the selected game type: ranked goes straight into the solo queue,
   * a private room is set up first, the other online modes open a party lobby, the rest the local lobby.
   */
  next(): void {
    const mode = this.playMode();
    if (mode === 'ranked') {
      if (this.rankedLocked()) return;
      void this.start();
    } else if (mode === 'private') {
      this.roomDraft.update((d) => ({ ...d, variant: this.variant() }));
      this.step.set('private');
    } else if (isPartyMode(mode)) this.openRoom(mode);
    else this.step.set('options');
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
    this.router.navigate(['/arena'], {
      queryParams: { kind: 'private', party: 'private', game: 'jigsaw', mode: d.mode, variant: d.variant, picture: d.picture, sabotage: d.sabotage ? 1 : 0, players: d.maxPlayers },
    });
  }

  /** Clicking a game type card selects it (Devam or a double click opens its lobby). */
  selectPlayMode(mode: PlayMode): void {
    this.playMode.set(mode);
    const sizes = this.sizes();
    if (sizes.length && !sizes.some((s) => s.pieces === this.selectedMode().pieces)) this.selectedMode.set(sizes[1] ?? sizes[0]);
  }

  /** Mode switch inside the lobby: online modes turn the lobby into a room. */
  switchMode(mode: PlayMode): void {
    this.pop.set(null);
    if (isPartyMode(mode)) return this.openRoom(mode);
    this.selectPlayMode(mode);
  }

  toggle(p: Exclude<Pop, null>): void {
    this.pop.set(this.pop() === p ? null : p);
  }

  /** Esc closes a popover, then goes back to the game types. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.pop()) this.pop.set(null);
    else if (this.joinOpen()) this.joinOpen.set(false);
    else if (this.step() === 'options') this.backToModes();
  }

  setPlayers(n: number): void {
    if (this.playerOptions().includes(n)) this.players.set(n);
  }

  /** −/+ through the allowed match sizes. */
  stepPlayers(dir: 1 | -1): void {
    const list = this.playerOptions();
    const i = list.indexOf(this.players());
    const next = list[Math.min(list.length - 1, Math.max(0, i + dir))];
    if (next !== undefined) this.players.set(next);
  }

  selectMode(mode: GameMode): void {
    this.selectedMode.set(mode);
    this.pop.set(null);
  }

  pickPicture(id: ArtThemeId): void {
    this.selectedPicture.set(id);
    this.pop.set(null);
  }

  shufflePreviews(): void {
    this.previewSeed.set(randomSeed());
    this.renderPreviews();
  }

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so picking the same file again still fires (change).
    input.value = '';
    if (!file) return;
    this.fileError.set(null);
    try {
      await this.setup.loadCustomImage(file);
      this.selectedPicture.set('custom');
      this.pop.set(null);
    } catch {
      this.fileError.set('hub.fileError');
    }
  }

  /** Join a friend's room by its code (from the game type screen). */
  joinRoom(): void {
    const code = this.joinCode().trim().toUpperCase();
    if (code.length < 4) return;
    this.router.navigate(['/arena'], { queryParams: { kind: 'private', game: 'jigsaw', code } });
  }

  /** A room lobby on the server for an online mode, carrying the choices made so far. */
  openRoom(party: PlayMode): void {
    const params: Record<string, string | number> = { kind: 'private', party, game: 'jigsaw', variant: this.variant() };
    const sizes = pieceOptions(party);
    if (sizes.some((s) => s.pieces === this.selectedMode().pieces)) params['mode'] = this.selectedMode().pieces;
    this.router.navigate(['/arena'], { queryParams: params });
  }

  async start(): Promise<void> {
    if (!this.canStart()) return;
    // No energy left: buy more, or play as practice (no XP/gold).
    if (!(await this.energy.gate(this.playMode() === 'bots' ? 'jigsaw' : undefined))) return;
    const mode = this.playMode();
    if (mode === 'bots') {
      this.router.navigate(['/play'], {
        queryParams: {
          pieces: this.selectedMode().pieces,
          picture: this.selectedPicture(),
          variant: this.variant(),
          // Same seed as the lobby, so the bots shown there are the ones you race.
          seed: this.previewSeed(),
          rakip: this.players() - 1,
          zorluk: this.levels().slice(0, this.players() - 1).join(','),
        },
      });
      return;
    }
    this.router.navigate(['/arena'], { queryParams: { kind: mode, game: 'jigsaw', variant: this.variant() } });
  }

  private renderPreviews(): void {
    const seed = this.previewSeed();
    this.themes.set(
      ART_THEMES.map((t) => ({
        ...t,
        preview: createArtCanvas(400, 300, t.id, seed).toDataURL('image/jpeg', 0.85),
      })),
    );
  }
}
