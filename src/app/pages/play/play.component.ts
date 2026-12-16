import { MatchTutorialComponent, TUTORIALS, TutorialStep, dailyTutorial, markTutorialSeen, needsTutorial } from '../../shared/match-tutorial.component';
import { viewW } from '../../core/viewport';
import { MatchPauseComponent } from '../../shared/match-pause.component';
import { botLook } from '../../core/race/bot-looks';
import { AvatarComponent } from '../../shared/avatar.component';
import { AfterViewInit, Component, ElementRef, HostListener, NgZone, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { AuthService } from '../../core/services/auth.service';
import { ART_THEMES, ArtThemeId, coverImageToCanvas, createArtCanvas } from '../../core/art/procedural-art';
import { BotRace, Racer, botRaceFor } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { Spectator } from '../arena/spectator';
import { BotMatch, lobbyBots, serverStandings, startBotMatch } from '../../core/race/bot-match';
import { GAME_MODES, GameSetupService } from '../../core/services/game-setup.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { createJigsawLayout } from '../../games/jigsaw/core/jigsaw-layout';

import { JigsawRecorder, encodeReplay } from '../../games/jigsaw/core/replay';
import { JigsawEngine } from '../../games/jigsaw/render/jigsaw-engine';
import { Variant } from '../../core/api/api.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { DailyChallengeService, DailyRunner } from '../../core/services/daily-challenge.service';
import { DailyResultComponent } from '../../shared/daily-result.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';
import { MatchRewardsComponent } from '../../shared/match-rewards.component';
import { IdleWatch, graceAfterWinner } from '../../core/race/idle-watch';
import { JIGSAW_FLY_MS, previewMs } from '../../core/race/intro-time';
import { MatchAlertsComponent } from '../../shared/match-alerts.component';

type Phase = 'loading' | 'intro' | 'countdown' | 'playing' | 'finished';

interface MatchResult {
  placement: number;
  timeMs: number;
  standings: Racer[];
}

/** What happened to the result on the server. */
type SaveState =
  | { kind: 'guest' }
  | { kind: 'saving' }
  | { kind: 'saved'; res: SubmitMatchResponse }
  | { kind: 'error'; message: string };

/** How long "Get ready" stays up (the board wiggles meanwhile) before 5-4-3-2-1. */
const READY_MS = 1600;

@Component({
  selector: 'app-play',
  standalone: true,
  imports: [MatchAlertsComponent, MatchTutorialComponent, MatchPauseComponent, AvatarComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, TranslatePipe, DailyResultComponent, GameIconComponent, IconsPipe, MedalComponent, MatchRewardsComponent],
  templateUrl: './play.component.html',
  styleUrl: './play.component.scss',
})
export class PlayComponent implements AfterViewInit, OnDestroy {
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLDivElement>;
  @ViewChild('specStage', { static: true }) specStageRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private zone = inject(NgZone);
  private setup = inject(GameSetupService);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly sound = inject(SoundService);
  private curtain = inject(CurtainService);
  private dailyChallenge = inject(DailyChallengeService);
  /** "Günün Oyunu" attempt: no bots, no pause, timed and ranked by the server. */
  daily: DailyRunner | null = null;

  readonly phase = signal<Phase>('loading');
  readonly countdown = signal<string>('HAZIR');
  readonly elapsed = signal(0);
  readonly connected = signal(0);
  readonly totalSteps = signal(1);
  readonly pieceCount = signal(0);
  private readonly modePieces = signal(0);
  private readonly pictureId = signal('');
  readonly modeName = computed(() => GAME_MODES.find((m) => m.pieces === this.modePieces())?.name ?? translate('play.customMode'));
  readonly pictureName = computed(() => {
    const id = this.pictureId();
    return id === 'custom' ? translate('play.customPicture') : ART_THEMES.find((t) => t.id === id)?.name ?? '';
  });
  readonly previewUrl = signal<string | null>(null);
  readonly showPreview = signal(false);
  readonly ghost = signal(false);
  readonly edgesOnly = signal(false);
  /** "Ekranı dondur": the table stays put, only pieces move (kept across rounds). */
  readonly viewLocked = signal(false);
  readonly variant = signal<Variant>('classic');
  readonly racers = signal<Racer[]>([]);
  /** The bot whose board is open (click in the standings). */
  readonly watchId = signal<string | null>(null);
  readonly watched = computed(() => this.racers().find((r) => r.id === this.watchId()) ?? null);
  readonly watchLoading = signal(false);
  /** The watched bot's table theme and frame. */
  readonly watchLook = computed(() => {
    const w = this.watched();
    return w ? botLook(w.name) : { frame: null, table: null };
  });
  /** The watched bot's board style (null: generic "bot board" label). */
  readonly botStyle = signal<string | null>(null);
  private spectator?: Spectator;
  /** What the spectator needs to rebuild this puzzle. */
  private specPuzzle?: { seed: number; mode: number; picture: string; variant: Variant; aspect: number; draw: (w: number, h: number) => HTMLCanvasElement };
  readonly toast = signal<string | null>(null);
  readonly result = signal<MatchResult | null>(null);
  readonly save = signal<SaveState>({ kind: 'guest' });
  /** The match ended without the player finishing (idle too long / every bot done): the reason's text key. */
  readonly forfeitNote = signal<string | null>(null);
  private idle?: IdleWatch;
  /** After the first bot finished: how long the player has left (null: nobody finished yet). */
  readonly graceLeft = signal<number | null>(null);
  /** The AFK warning's countdown (null: no warning up). */
  readonly idleLeft = signal<number | null>(null);
  readonly savedResult = computed(() => {
    const s = this.save();
    return s.kind === 'saved' ? s.res : null;
  });
  readonly saveError = computed(() => {
    const s = this.save();
    return s.kind === 'error' ? s.message : null;
  });

  readonly ranked = signal(false);
  readonly emotes = new EmoteChannel();
  readonly tableCss = tableCss;
  readonly tableBackground = computed(() => this.auth.user()?.table?.value ?? null);
  readonly tier = tierStyle;

  readonly progress = computed(() => this.connected() / this.totalSteps());
  readonly timeText = computed(() => formatTime(this.elapsed()));

  private engine?: JigsawEngine;
  private bots?: BotRace;
  private startAt = 0;
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private destroyed = false;
  private seed = 0;
  private mode = 0;
  private picture = '';
  private announced = new Set<string>();
  private startedAt = new Date();
  /** Recorded with the result (shown in match detail). */
  private playStats = { moves: 0, previewUsed: false, ghostUsed: false, edgesUsed: false };
  /** Günün Oyunu proof: ms after the start of every join. */
  private joinLog: number[] = [];
  private lastConnected = 0;
  /** Moves of this solve, uploaded as a replay once the result is saved. */
  private recorder = new JigsawRecorder();

  async ngAfterViewInit(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('gunluk')) {
      this.daily = this.dailyChallenge.takeRunner('jigsaw');
      if (!this.daily) {
        this.router.navigate(['/gunun-oyunu']);
        return;
      }
    }
    const today = this.daily?.challenge;
    const requested = today?.size ?? (Number(params.get('pieces')) || 48);
    const picture = (today?.picture ?? params.get('picture') ?? 'sunset') as ArtThemeId | 'custom';
    this.mode = requested;
    this.picture = picture;
    this.variant.set(!today && params.get('variant') === 'rotate' ? 'rotate' : 'classic');
    // Bot matches are always unranked: ranked is played online in the arena.
    this.ranked.set(false);

    // Ranked needs an unlocked account, a ranked mode and no custom picture (the server checks this too).
    const u = this.auth.user();
    const rankedMode = GAME_MODES.find((m) => m.pieces === requested)?.rankedAllowed ?? false;
    if (
      this.ranked() &&
      !this.auth.restoring() &&
      (!u || !u.games.jigsaw.rankedUnlocked || !rankedMode || picture === 'custom')
    ) {
      this.router.navigate(['/oyun', 'jigsaw']);
      return;
    }

    const custom = this.setup.customImage();
    if (picture === 'custom' && !custom) {
      this.router.navigate(['/oyun', 'jigsaw']);
      return;
    }

    // The server picks the board and keeps the bots' levels (bot matches are practice: no energy, no reward).
    let match: BotMatch | null = null;
    if (today) this.seed = today.seed;
    else {
      match = await startBotMatch(this.api, this.auth.loggedIn(), 'jigsaw', requested, lobbyBots(params.get('rakip'), params.get('zorluk')), (r) => this.auth.setUser(r.user));
      if (this.destroyed) return;
      if (match.error) this.showToast(match.error);
      this.seed = match.seed;
      this.ticketId = match.ticketId;
    }

    const aspect = picture === 'custom' && custom ? clamp(custom.width / custom.height, 0.6, 1.9) : 4 / 3;
    const layout = createJigsawLayout({ seed: this.seed, pieceCount: requested, aspect, rotate: this.variant() === 'rotate' });
    const canvas =
      picture === 'custom' && custom
        ? coverImageToCanvas(custom, layout.width, layout.height)
        : createArtCanvas(layout.width, layout.height, picture as ArtThemeId, this.seed);

    this.specPuzzle = {
      seed: this.seed,
      mode: requested,
      picture,
      variant: this.variant(),
      aspect,
      draw: (w, h) => (picture === 'custom' && custom ? coverImageToCanvas(custom, w, h) : createArtCanvas(w, h, picture as ArtThemeId, this.seed)),
    };
    this.pieceCount.set(layout.pieceCount);
    this.totalSteps.set(layout.pieceCount - 1);
    this.modePieces.set(requested);
    this.pictureId.set(picture);
    this.previewUrl.set(canvas.toDataURL('image/jpeg', 0.8));

    // Rivals chosen in the setup lobby (1-3 bots), as the server keeps them on the ticket.
    if (match) this.bots = botRaceFor('jigsaw', this.seed, layout.pieceCount - 1, layout.pieceCount, match.levels);
    this.refreshRacers(null);

    // Rendering runs outside Angular's zone; callbacks re-enter it explicitly.
    await this.zone.runOutsideAngular(async () => {
      this.engine = new JigsawEngine(layout, canvas, {
        onProgress: (connected) => this.zone.run(() => {
          if (this.phase() === 'playing') {
            for (let i = this.lastConnected; i < connected; i++) this.joinLog.push(Math.round(performance.now() - this.startAt));
          }
          this.lastConnected = Math.max(this.lastConnected, connected);
          this.connected.set(connected);
        }),
        onPickUp: () => {
          this.playStats.moves++;
          this.sound.pickUp();
        },
        onSnap: (kind) => (kind === 'board' ? this.sound.board() : this.sound.join()),
        onComplete: () => this.zone.run(() => this.finish()),
        onAction: (a) => this.recorder.record(a),
      });
      const wide = viewW() > 900;
      this.engine.setSafeArea({ top: 100, right: wide ? 270 : 12, bottom: 70, left: 12 });
      await this.engine.init(this.stageRef.nativeElement);
      // The opening show starts from the solved picture (see intro()): never show the scattered table first.
      this.engine.showAssembled();
      this.engine.setViewLocked(this.viewLocked());
    });

    // The player may have left while the puzzle was being prepared: ngOnDestroy already
    // ran, so starting the countdown now would leave its timers running forever.
    if (this.destroyed) return;

    // The await above resumes outside Angular's zone; timers started there would never
    // refresh the screen (frozen clock/countdown), so start the match flow inside the zone.
    // Wait until the transition curtain is fully open, or "3" is spent behind it.
    await this.curtain.whenRevealed();
    if (this.destroyed) return;
    await this.zone.run(() => this.firstTime('jigsaw'));
    if (this.destroyed) return;
    // The picture appears solved, then the pieces fly to the table; the countdown follows.
    await this.zone.run(() => this.intro());
    if (this.destroyed) return;
    this.zone.run(() => this.runCountdown());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.idle?.destroy();
    clearInterval(this.timer);
    this.timeouts.forEach(clearTimeout);
    this.engine?.destroy();
    this.spectator?.destroy();
    this.emotes.dispose();
  }

  // ------------------------------------------------------------ spectating bots

  /** Opens a bot's board: acted out from its progress, like in online matches. */
  async watch(r: Racer): Promise<void> {
    if (r.isPlayer) return this.stopWatching();
    // No copying: rivals' boards open once your own puzzle is done.
    if (this.phase() !== 'finished') return this.showToast(translate('srv.watchAfterFinish'));
    if (!this.specPuzzle) return;
    if (this.watchId() === r.id) return this.stopWatching();
    this.spectator?.destroy();
    this.watchId.set(r.id);
    this.watchLoading.set(true);
    const spectator = new Spectator(this.specStageRef.nativeElement, true, specSafeArea());
    this.spectator = spectator;
    const progress = r.finishedAt !== null ? 1 : r.progress;
    await this.zone.runOutsideAngular(() => spectator.load(this.specPuzzle!, [], progress, r.id + r.name));
    if (this.spectator === spectator) {
      this.watchLoading.set(false);
      this.botStyle.set(spectator.style.label);
    }
  }

  stopWatching(): void {
    this.spectator?.destroy();
    this.spectator = undefined;
    this.watchId.set(null);
    this.watchLoading.set(false);
  }

  sendEmote(emoji: string): void {
    this.emotes.show('me', emoji);
    this.emotes.playerSent(this.bots?.racers.filter((b) => b.finishedAt === null) ?? []);
  }


  // ------------------------------------------------------------ pause (bot matches)

  readonly paused = signal(false);
  private pausedAt = 0;

  /** Stops the clock and the bots; on resume the start time moves by the paused span. */
  togglePause(): void {
    if (!this.paused()) {
      // The server clock keeps running in Günün Oyunu, so there is no pause.
      if (this.phase() !== 'playing' || this.daily) return;
      this.paused.set(true);
      this.pausedAt = performance.now();
      clearInterval(this.timer);
      this.engine?.setInteractive(false);
      return;
    }
    this.startAt += performance.now() - this.pausedAt;
    this.paused.set(false);
    this.timer = setInterval(() => this.tick(), 100);
    this.engine?.setInteractive(true);
  }

  // ------------------------------------------------------------ toolbar

  toggleGhost(): void {
    this.ghost.update((v) => !v);
    if (this.ghost() && this.phase() === 'playing') this.playStats.ghostUsed = true;
    this.engine?.setGhostVisible(this.ghost());
  }

  togglePreview(): void {
    this.showPreview.update((v) => !v);
    if (this.showPreview() && this.phase() === 'playing') this.playStats.previewUsed = true;
  }

  gatherEdges(): void {
    if (this.phase() !== 'playing') return;
    this.playStats.edgesUsed = true;
    this.engine?.gatherEdges();
  }

  fit(): void {
    this.engine?.fitView();
  }

  toggleEdgesOnly(): void {
    this.edgesOnly.update((v) => !v);
    this.engine?.setEdgesOnly(this.edgesOnly());
  }

  toggleViewLock(): void {
    this.viewLocked.update((v) => !v);
    this.engine?.setViewLocked(this.viewLocked());
  }

  rotate(): void {
    this.engine?.rotateAtPointer();
  }

  /** Custom pictures aren't stored on the server, so only built-in pictures get a replay. */
  private uploadReplay(matchId: number): void {
    if (this.picture === 'custom' || !this.recorder.actions.length) return;
    const replay = this.recorder.build({ seed: this.seed, pieces: this.mode, picture: this.picture, variant: this.variant() });
    this.api.saveReplay(matchId, replay.durationMs, encodeReplay(replay)).subscribe({ error: () => undefined });
  }

  zoom(factor: number): void {
    this.engine?.zoomBy(factor);
  }

  async playAgain(): Promise<void> {
    const { seed: _old, ...params } = this.route.snapshot.queryParams;
    // Leave and re-enter the route so a fresh component (and engine) is created.
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/play'], { queryParams: params }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  goLogin(): void {
    this.router.navigate(['/giris']);
  }

  /** Back to the bots' mode screen (where this match was set up). */
  home(): void {
    this.router.navigate(this.daily ? ['/gunun-oyunu'] : ['/oyna', 'bots']);
  }

  lobby(): void {
    this.router.navigate(['/']);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.repeat || this.paused()) return;
    switch (e.key.toLowerCase()) {
      case 'p':
        this.togglePreview();
        break;
      case 'g':
        this.toggleGhost();
        break;
      case 'e':
        this.gatherEdges();
        break;
      case 'k':
        this.toggleEdgesOnly();
        break;
      case 'r':
        this.rotate();
        break;
      case 'f':
        this.fit();
        break;
      case 'l':
        this.toggleViewLock();
        break;
      case 'escape':
        this.showPreview.set(false);
        this.stopWatching();
        break;
    }
  }

  // ------------------------------------------------------------ match flow

  private async intro(): Promise<void> {
    this.phase.set('intro');
    this.sound.music('match');
    // Solved picture (easy 2 s, medium 1.5 s, hard 1 s), then the pieces fly to the table on the right.
    const hold = previewMs('jigsaw', this.totalSteps() + 1);
    this.timeouts.push(setTimeout(() => this.sound.swoosh(), hold));
    await this.engine?.playIntro((hold + JIGSAW_FLY_MS) / 1000, hold / 1000);
  }

  private runCountdown(): void {
    // The match music starts with the opening show (not behind the tutorial or loading).
    this.sound.music('match');
    this.phase.set('countdown');
    const steps = ['HAZIR', '5', '4', '3', '2', '1', 'BAŞLA!'];
    steps.forEach((label, i) => {
      this.timeouts.push(
        setTimeout(() => {
          this.countdown.set(label);
          if (i === 0) this.sound.matchIntro();
          else this.sound.countdown(i === steps.length - 1);
          if (i === steps.length - 1) this.begin();
        }, i === 0 ? 0 : READY_MS + (i - 1) * 800),
      );
    });
  }

  /** From the server when the match started; null: practice board, not saved. */
  private ticketId: string | null = null;

  private begin(): void {
    if (this.daily) this.daily.start();
    this.phase.set('playing');
    this.engine?.setInteractive(true);
    this.startAt = performance.now();
    this.startedAt = new Date();
    this.recorder.restart();
    // Helpers left open from the countdown count as used from the start.
    if (this.showPreview()) this.playStats.previewUsed = true;
    if (this.ghost()) this.playStats.ghostUsed = true;
    this.timer = setInterval(() => this.tick(), 100);
    // AFK rule: hint after 10 s, out (last place) after 40 s without a touch. Not in Günün Oyunu (solo, own clock).
    if (!this.daily) {
      this.idle = new IdleWatch({
        hint: () => this.engine?.showHint(),
        clear: () => this.engine?.clearHint(),
        out: () => this.forfeit('idle.out'),
      });
    }
  }

  /**
   * The match ends without the player finishing: idle too long, or every bot is done
   * (all but one finished, nothing left to race for). Last place, nothing is saved (practice).
   */
  private forfeit(note: string, asLast = true): void {
    if (this.phase() !== 'playing') return;
    this.graceLeft.set(null);
    this.idleLeft.set(null);
    clearInterval(this.timer);
    this.idle?.destroy();
    this.engine?.clearHint();
    this.engine?.setInteractive(false);
    const timeMs = performance.now() - this.startAt;
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(null);
    const me = standings.find((r) => r.isPlayer)!;
    // Idle / everyone else done: last. Time up: unfinished players by progress.
    const ordered = asLast ? [...standings.filter((r) => !r.isPlayer), me] : standings;
    const placement = ordered.indexOf(me) + 1;
    this.racers.set(ordered);
    this.phase.set('finished');
    this.forfeitNote.set(note);
    this.stopWatching();
    this.sound.matchOver(placement);
    this.result.set({ placement, timeMs, standings: ordered });
  }

  private tick(): void {
    // Today's attempt was refused by the server: stop the board, the result card explains why.
    if (this.daily?.failed()) {
      clearInterval(this.timer);
      this.engine?.setInteractive(false);
      this.phase.set('finished');
      return;
    }
    const now = performance.now() - this.startAt;
    this.elapsed.set(now);
    this.bots?.update(now);
    this.refreshRacers(null);
    this.idle?.check(!this.paused());
    this.idleLeft.set(this.idle?.outIn() ?? null);
    // 3 of 4 done (every bot): the last place is decided, the match closes.
    if (this.bots?.racers.length && this.bots.racers.every((b) => b.finishedAt !== null)) return this.forfeit('play.allFinished');
    // The first finisher starts the clock for the rest (like online matches).
    const firsts = (this.bots?.racers ?? []).map((b) => b.finishedAt).filter((t): t is number => t !== null);
    if (firsts.length && this.phase() === 'playing') {
      const first = Math.min(...firsts);
      const left = first + graceAfterWinner(first) - now;
      this.graceLeft.set(Math.max(0, left));
      if (left <= 0) return this.forfeit('play.timeUp', false);
    }
    const watched = this.bots?.racers.find((b) => b.id === this.watchId());
    if (watched && this.spectator) {
      const p = watched.finishedAt !== null ? 1 : watched.progress;
      this.zone.runOutsideAngular(() => this.spectator?.setBotProgress(p));
    }
    for (const bot of this.bots?.racers ?? []) {
      if (bot.finishedAt !== null && !this.announced.has(bot.id)) {
        this.announced.add(bot.id);
        this.emotes.botFinished(bot);
        this.showToast(translate('play.botFinished', { avatar: bot.avatar, name: bot.name, time: formatTime(bot.finishedAt) }));
      }
    }
  }

  private finish(): void {
    if (this.phase() === 'finished') return;
    clearInterval(this.timer);
    this.idle?.destroy();
    this.graceLeft.set(null);
    this.idleLeft.set(null);
    this.engine?.clearHint();
    const timeMs = performance.now() - this.startAt;
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(timeMs);
    const placement = standings.findIndex((r) => r.isPlayer) + 1;
    this.phase.set('finished');
    this.stopWatching();
    if (this.daily) this.daily.finish(timeMs, 0, this.playStats.moves, { joins: this.joinLog });
    else this.submitResult(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        // The server's order, if it already answered; else ours (updated when it does).
        const saved = this.savedResult();
        const decided = saved ? serverStandings(saved, standings) : null;
        const place = decided && saved ? saved.placement : placement;
        this.sound.matchOver(this.daily ? 1 : place);
        this.result.set({ placement: place, timeMs, standings: decided ?? standings });
      }, 1400),
    );
  }

  private submitResult(standings: Racer[], timeMs: number): void {
    if (!this.auth.loggedIn()) {
      this.save.set({ kind: 'guest' });
      return;
    }
    if (!this.ticketId) {
      this.save.set({ kind: 'error', message: translate('play.notSaved') });
      return;
    }
    this.save.set({ kind: 'saving' });
    this.api
      .submitMatch({
        ticketId: this.ticketId,
        gameType: 'jigsaw',
        ranked: false,
        startedAt: this.startedAt.toISOString(),
        stats: this.playStats,
        mode: this.mode,
        pieceCount: this.pieceCount(),
        seed: this.seed,
        picture: this.picture,
        variant: this.variant(),
        timeMs: Math.round(timeMs),
        // Proof of the solve: when each join happened.
        joins: this.joinLog,
      })
      .subscribe({
        next: (res) => {
          this.save.set({ kind: 'saved', res });
          this.auth.setUser(res.user);
          this.uploadReplay(res.matchId);
          const decided = serverStandings(res, standings);
          const shown = this.result();
          if (decided) {
            this.racers.set(decided);
            if (shown) this.result.set({ ...shown, placement: res.placement, standings: decided });
          }
        },
        error: (err) => this.save.set({ kind: 'error', message: errorMessage(err) }),
      });
  }

  private refreshRacers(playerFinishedAt: number | null): Racer[] {
    const u = this.auth.user();
    const me: Racer = {
      id: 'me',
      name: u?.username ?? translate('play.you'),
      avatar: u?.avatar ?? '😎',
      color: '#7c5cff',
      isPlayer: true,
      progress: this.progress(),
      finishedAt: playerFinishedAt,
    };
    const all = [me, ...(this.bots?.racers ?? []).map((r) => ({ ...r }))];
    all.sort((a, b) => {
      if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
      if (a.finishedAt !== null) return -1;
      if (b.finishedAt !== null) return 1;
      return b.progress - a.progress;
    });
    this.racers.set(all);
    return all;
  }

  private showToast(text: string): void {
    this.toast.set(text);
    this.timeouts.push(setTimeout(() => this.toast.set(null), 2600));
  }

  readonly format = formatTime;

  // ------------------------------------------------------------ first-match tutorial

  readonly tutorialSteps = signal<TutorialStep[] | null>(null);
  private tutorialEnd?: () => void;

  /** Before a player's very first match of this game: a short how-to, then the countdown. */
  private firstTime(game: 'jigsaw' | 'memory' | 'sudoku'): Promise<void> {
    const uid = this.auth.user()?.id;
    // Günün Oyunu is timed from BAŞLA, so no tutorial in the middle of it.
    const g = this.auth.user()?.games[game];
    if (this.daily || !needsTutorial(game, uid, (g?.unrankedPlayed ?? 0) + (g?.rankedPlayed ?? 0))) return Promise.resolve();
    this.tutorialSteps.set(this.daily ? dailyTutorial(TUTORIALS[game]) : TUTORIALS[game]);
    return new Promise((resolve) => {
      this.tutorialEnd = () => {
        markTutorialSeen(game, uid);
        this.tutorialSteps.set(null);
        resolve();
      };
    });
  }

  endTutorial(): void {
    this.tutorialEnd?.();
    this.tutorialEnd = undefined;
  }
}

/** Room the match HUD takes around a watched board. */
function specSafeArea() {
  return { top: 110, right: viewW() > 900 ? 270 : 12, bottom: 80, left: 12 };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
