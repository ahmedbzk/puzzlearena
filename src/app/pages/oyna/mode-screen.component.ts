import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { ApiService, RushBoard, Variant } from '../../core/api/api.service';
import { GAMES, SelectedGameService } from '../../core/games';
import { I18nService, TranslatePipe } from '../../core/i18n/i18n.service';
import { LiveService } from '../../core/live/live.service';
import { BOT_LEVELS, BotLevel, OnlineGame, PLAYER_OPTIONS, costsEnergy, modeCard } from '../../core/play-modes';
import { BotRace } from '../../core/race/bot-race';
import { botLook } from '../../core/race/bot-looks';
import { AuthService } from '../../core/services/auth.service';
import { GameSetupService } from '../../core/services/game-setup.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { AvatarComponent } from '../../shared/avatar.component';
import { GameIconComponent } from '../../shared/game-icon.component';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { artThumbs } from '../../shared/room-settings-form.component';
import { PageTurnService } from './page-turn.service';
import { ModeSettings, OTHER_MODES, OtherMode, PlayLauncherService, defaultPlayers, defaultSize, modeSizes } from './play-launcher.service';
import { useNavBack } from '../../shared/nav-back.service';

type SetId = 'players' | 'size' | 'rivals' | 'level' | 'variant' | 'picture';
interface SetRow {
  id: SetId;
  icon: string;
  color: string;
  label: string;
  value: string;
  sub?: string;
  /** Picture card: the chosen picture's thumbnail (none = random, shows the dice). */
  img?: string;
  upload?: boolean;
  idx: number;
  dots: number[];
}

/** Each game's own colour for its tile. */
const GAME_COLORS: Record<string, string> = { jigsaw: '#3b82f6', sudoku: '#a855f7', memory: '#f59e0b' };

/**
 * One mode's own screen (/oyna/duel, /oyna/royale, /oyna/rush, /oyna/bots):
 * game and settings on the left with one start button, the stage in the middle,
 * every mode on the right (the same side as on OYNA). There is no second lobby after it.
 */
@Component({
  selector: 'app-mode-screen',
  standalone: true,
  imports: [GameIconComponent, AvatarComponent, TranslatePipe, NoEmojiPipe],
  templateUrl: './mode-screen.component.html',
  styleUrls: ['./mode-screen.component.scss'],
})
export class ModeScreenComponent {
  readonly auth = inject(AuthService);
  private live = inject(LiveService);
  private router = inject(Router);
  private api = inject(ApiService);
  private launcher = inject(PlayLauncherService);
  private selected = inject(SelectedGameService);
  private turn = inject(PageTurnService);
  readonly setup = inject(GameSetupService);

  readonly mode = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('mode') as OtherMode)), { initialValue: 'duel' as OtherMode });
  readonly card = computed(() => modeCard(this.mode()));
  readonly modes = computed(() => OTHER_MODES.filter((m) => this.live.isModeOpen(m)).map((m) => modeCard(m)));
  readonly games = computed(() => GAMES.filter((g) => g.available && this.live.isGameOpen(g.id)));
  readonly costsEnergy = costsEnergy;
  readonly gameColor = (id: string) => GAME_COLORS[id] ?? '#64748b';
  private i18n = inject(I18nService);

  private readonly picked = signal<OnlineGame | null>(null);
  /** The game to play: the one tapped here, else the last one played, else the first open one. */
  readonly game = computed<OnlineGame | null>(() => {
    const open = this.games().map((g) => g.id as OnlineGame);
    const want = this.picked() ?? (this.selected.game().id as OnlineGame);
    return open.includes(want) ? want : (open[0] ?? null);
  });
  readonly isRoomMode = computed(() => this.mode() === 'duel' || this.mode() === 'royale');
  readonly starting = signal(false);

  // ------------------------------------------------------------ settings (left panel)
  readonly size = signal(0);
  readonly variant = signal<Variant>('classic');
  readonly players = signal(8);
  readonly rivals = signal(3);
  readonly level = signal<BotLevel>('normal');
  readonly picture = signal<string>('random');
  readonly seed = signal(randomSeed());
  readonly picError = signal(false);

  readonly sizes = computed(() => {
    const g = this.game();
    return g && this.mode() !== 'rush' ? modeSizes(this.mode(), g) : [];
  });
  readonly sizeKey = computed(() => (this.game() === 'sudoku' ? 'hub.difficulty' : this.game() === 'memory' ? 'hub.deck' : 'arena.pieceCount'));
  readonly playerChoices = computed(() => (this.mode() === 'royale' ? PLAYER_OPTIONS.royale : []));
  readonly botLevels = BOT_LEVELS;
  readonly rivalChoices = [1, 2, 3];
  readonly isJigsaw = computed(() => this.game() === 'jigsaw');
  readonly pics = artThumbs().slice(0, 6);
  /** The very bots you will race (same seed as the match). */
  readonly bots = computed(() => new BotRace(this.seed(), 10, this.rivals()).racers);
  readonly look = botLook;
  /** Eleme: one empty seat per rival you will meet. */
  readonly seats = computed(() => Array.from({ length: Math.max(1, this.players() - 1) }, (_, i) => i));
  readonly rush = signal<RushBoard | null>(null);

  /** The settings as big ◀ value ▶ cards: one loop in the template draws them all. */
  readonly rows = computed<SetRow[]>(() => {
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const out: SetRow[] = [];
    const g = this.game();
    const add = (id: SetId, icon: string, color: string, label: string, opts: unknown[], cur: unknown, value: string, extra: Partial<SetRow> = {}) =>
      out.push({ id, icon, color, label, value, idx: Math.max(0, opts.indexOf(cur)), dots: opts.map((_, i) => i), ...extra });

    const pc = this.playerChoices();
    if (pc.length) add('players', 'friends', '#a78bfa', t('arena.playerCount'), pc, this.players(), t('mscreen.playersN', { n: this.players() }));

    const sz = this.sizes();
    if (sz.length) {
      const s = sz.find((o) => o.pieces === this.size()) ?? sz[0];
      const sudoku = g === 'sudoku';
      add('size', g ?? 'jigsaw', '#38bdf8', this.mode() === 'royale' && g === 'jigsaw' ? t('mscreen.finalSize') : t(this.sizeKey()), sz.map((o) => o.pieces), s.pieces,
        sudoku ? s.name : String(s.pieces), { sub: sudoku ? undefined : s.name });
    }
    if (this.mode() === 'bots') {
      add('rivals', 'bot', '#4ade80', t('mscreen.bots'), this.rivalChoices, this.rivals(), t('mscreen.botsN', { n: this.rivals() }));
      const lv = BOT_LEVELS.find((l) => l.id === this.level()) ?? BOT_LEVELS[1];
      add('level', 'shieldlevel', lv.color, t('hub.botLevel'), BOT_LEVELS.map((l) => l.id), lv.id, lv.name);
    }
    if (this.isJigsaw()) {
      const rot = this.variant() === 'rotate';
      add('variant', rot ? 'tornado' : 'puzzlemove', '#f59e0b', t('arena.rules'), ['classic', 'rotate'], this.variant(),
        rot ? t('arena.rotatingShort').replace(/^\S+\s/, '') : t('arena.classic'));
    }
    if (this.mode() === 'bots' && this.isJigsaw()) {
      const opts = this.picOptions();
      const p = this.picture();
      const thumb = p === 'custom' ? (this.setup.customImageUrl() ?? undefined) : this.pics.find((x) => x.id === p)?.src;
      const name = p === 'random' ? t('arena.random') : p === 'custom' ? t('arena.ownPicture') : t('art.' + p + '.name');
      add('picture', 'dice', '#ec4899', t('arena.picture'), opts, p, name, { img: thumb, upload: true });
    }
    return out;
  });
  private readonly picOptions = computed(() => ['random', ...this.pics.map((p) => p.id), ...(this.setup.customImageUrl() ? ['custom'] : [])]);

  /** ◀ / ▶ on a settings card: the previous or next choice, wrapping around. */
  step(id: SetId, d: number): void {
    const cycle = <T>(list: readonly T[], cur: T, set: (v: T) => void) => {
      if (!list.length) return;
      const i = list.indexOf(cur);
      set(list[(((i < 0 ? 0 : i) + d) % list.length + list.length) % list.length]);
    };
    switch (id) {
      case 'players': return cycle(this.playerChoices(), this.players(), (v) => this.players.set(v));
      case 'size': return cycle(this.sizes().map((s) => s.pieces), this.size(), (v) => this.size.set(v));
      case 'rivals': return cycle(this.rivalChoices, this.rivals(), (v) => this.setRivals(v));
      case 'level': return cycle(BOT_LEVELS.map((l) => l.id), this.level(), (v) => this.level.set(v));
      case 'variant': return cycle<Variant>(['classic', 'rotate'], this.variant(), (v) => this.variant.set(v));
      case 'picture': return cycle(this.picOptions(), this.picture(), (v) => this.picture.set(v));
    }
  }

  constructor() {
    useNavBack(() => this.back(), computed(() => this.card().name));
    // An unknown or closed mode goes back to OYNA.
    const m = this.mode();
    if (!OTHER_MODES.includes(m) || !this.live.isModeOpen(m)) void this.router.navigate(['/oyna'], { replaceUrl: true });

    // A new mode or game: the last choices made for it, else its defaults.
    effect(() => {
      const mode = this.mode();
      const game = this.game();
      if (!game) return;
      untracked(() => {
        const mem = this.launcher.remembered(mode, game);
        const sizes = modeSizes(mode, game).map((s) => s.pieces);
        this.size.set(mem.size && sizes.includes(mem.size) ? mem.size : defaultSize(mode, game));
        this.variant.set(game === 'jigsaw' ? (mem.variant ?? 'classic') : 'classic');
        this.players.set(mem.players ?? defaultPlayers(mode));
        this.rivals.set(mem.rivals ?? 3);
        this.level.set(mem.level ?? 'normal');
        this.picture.set(mem.picture === 'custom' && !this.setup.customImage() ? 'random' : (mem.picture ?? 'random'));
        this.seed.set(randomSeed());
        if (mode === 'rush') this.loadRush(game);
      });
    });
  }

  private loadRush(game: OnlineGame): void {
    this.rush.set(null);
    this.api.rushBoard(game, 'all', 3).subscribe({ next: (r) => this.rush.set(r), error: () => undefined });
  }

  pickGame(id: string): void {
    this.picked.set(id as OnlineGame);
  }
  setRivals(n: number): void {
    this.rivals.set(n);
  }
  async upload(e: Event): Promise<void> {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    this.picError.set(false);
    try {
      await this.setup.loadCustomImage(file);
      this.picture.set('custom');
    } catch {
      this.picError.set(true);
    }
  }

  // ------------------------------------------------------------ moving between screens (page turn)
  openMode(m: string): void {
    this.turn.go(['/oyna', m], { replaceUrl: true });
  }
  quick(): void {
    this.turn.go(['/oyna']);
  }
  rooms(): void {
    void this.router.navigate(['/odalar']);
  }
  back(): void {
    this.turn.go(['/oyna']);
  }

  async go(invite = false): Promise<void> {
    const g = this.game();
    if (!g || this.starting()) return;
    if (this.mode() === 'bots' && this.picture() === 'custom' && !this.setup.customImage()) this.picture.set('random');
    const s: ModeSettings = {
      size: this.size(),
      variant: this.variant(),
      players: this.players(),
      rivals: this.rivals(),
      level: this.level(),
      picture: this.picture(),
      seed: this.seed(),
    };
    this.starting.set(true);
    try {
      await this.launcher.start(this.mode(), g, s, { invite });
    } finally {
      this.starting.set(false);
    }
  }
}
