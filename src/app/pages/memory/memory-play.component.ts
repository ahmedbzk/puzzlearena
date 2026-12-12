import { MatchTutorialComponent, TUTORIALS, TutorialStep, dailyTutorial, markTutorialSeen, needsTutorial } from '../../shared/match-tutorial.component';
import { MatchPauseComponent } from '../../shared/match-pause.component';
import { firstValueFrom } from 'rxjs';
import { lobbyBots, serverStandings, startBotMatch } from '../../core/race/bot-match';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { BotRace, Racer, botRaceFor } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { MemoryCard, deckSize, bestGrid, faceText, hiddenDeck, localFaces } from '../../games/memory/memory-deck';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { DailyChallengeService, DailyRunner } from '../../core/services/daily-challenge.service';
import { DailyResultComponent } from '../../shared/daily-result.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';
import { MatchRewardsComponent } from '../../shared/match-rewards.component';

type Phase = 'countdown' | 'playing' | 'finished';
type SaveState =
  | { kind: 'saving' }
  | { kind: 'saved'; res: SubmitMatchResponse }
  | { kind: 'error'; message: string };

const MISMATCH_MS = 750;
const GAP = 10;

/** Memory cards race: same shuffled deck for everyone, find all pairs first. */
/** How long "Get ready" stays up (the board wiggles meanwhile) before 5-4-3-2-1. */
const READY_MS = 1600;

@Component({
  selector: 'app-memory-play',
  standalone: true,
  imports: [GameIconComponent, MatchTutorialComponent, MatchPauseComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, TranslatePipe, DailyResultComponent, IconsPipe, MedalComponent, MatchRewardsComponent],
  templateUrl: './memory-play.component.html',
  styleUrls: ['../play/play.component.scss', './memory-play.component.scss'],
})
export class MemoryPlayComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('board', { static: true }) boardRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly sound = inject(SoundService);
  private curtain = inject(CurtainService);
  private dailyChallenge = inject(DailyChallengeService);
  /** "Günün Oyunu" attempt: no bots, no pause, timed and ranked by the server. */
  daily: DailyRunner | null = null;
  private destroyed = false;

  readonly phase = signal<Phase>('countdown');
  readonly countdown = signal('HAZIR');
  readonly deck = signal<MemoryCard[]>([]);
  readonly open = signal<number[]>([]);
  readonly matched = signal<Set<number>>(new Set());
  readonly moves = signal(0);
  readonly elapsed = signal(0);
  readonly racers = signal<Racer[]>([]);
  readonly toast = signal<string | null>(null);
  readonly result = signal<{ placement: number; timeMs: number; standings: Racer[] } | null>(null);
  readonly save = signal<SaveState>({ kind: 'saving' });
  readonly cardW = signal(100);
  /** Grid columns, chosen to fit the screen (see bestGrid). */
  readonly cols = signal(4);

  readonly ranked = signal(false);
  readonly emotes = new EmoteChannel();
  readonly size = signal(deckSize(16));
  readonly pairs = computed(() => this.size().cards / 2);
  readonly found = computed(() => this.matched().size / 2);
  readonly progress = computed(() => this.found() / this.pairs());
  readonly timeText = computed(() => formatTime(this.elapsed()));
  readonly tableCss = tableCss;
  readonly tableBackground = computed(() => this.auth.user()?.table?.value ?? null);
  readonly savedResult = computed(() => {
    const s = this.save();
    return s.kind === 'saved' ? s.res : null;
  });
  readonly saveError = computed(() => {
    const s = this.save();
    return s.kind === 'error' ? s.message : null;
  });

  readonly format = formatTime;
  readonly tier = tierStyle;

  private bots?: BotRace;
  /** Faces turned up so far (null: never seen). The deck itself stays on the server. */
  readonly faces = signal<(number | null)[]>([]);
  readonly faceText = faceText;
  /** Asks for the face of a card (server: bot ticket or Günün Oyunu; local: practice board). */
  private dealer: (card: number, t: number) => Promise<number> = () => Promise.reject();
  /** A card is being turned up (waiting for its face). */
  private flipping = false;
  /** Card that is lifting while the server sends its face (shown at once, so a tap never feels lost). */
  readonly pending = signal<number | null>(null);
  /** A tap made while the board was busy (waiting for a face, or a wrong pair still showing): played next. */
  private queued: MemoryCard | null = null;
  private ticketId: string | null = null;
  private startAt = 0;
  private startedAt = new Date();
  private locked = false;
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private announced = new Set<string>();
  private resizeObserver?: ResizeObserver;

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('gunluk')) {
      this.daily = this.dailyChallenge.takeRunner('memory');
      if (!this.daily) {
        this.router.navigate(['/gunun-oyunu']);
        return;
      }
    }
    this.size.set(deckSize(this.daily?.challenge.size ?? (Number(q.get('kart')) || 16)));
    // Bot matches are always unranked (ranked is played online).
    this.ranked.set(false);
    const cards = this.size().cards;
    this.deck.set(hiddenDeck(cards));
    this.faces.set(Array(cards).fill(null));

    if (this.daily) {
      // Günün Oyunu: the server times the run and reveals every card.
      this.dealer = (card) => firstValueFrom(this.api.flipDailyCard(card)).then((r) => r.face);
    } else {
      // The server picks the board and keeps the bots' levels (bot matches are practice: no energy, no reward).
      const match = await startBotMatch(this.api, this.auth.loggedIn(), 'memory', cards, lobbyBots(q.get('rakip'), q.get('zorluk')), (r) => this.auth.setUser(r.user));
      if (this.destroyed) return;
      if (match.error) this.showToast(match.error);
      this.ticketId = match.ticketId;
      const ticketId = match.ticketId;
      if (ticketId) this.dealer = (card, t) => firstValueFrom(this.api.flipCard(ticketId, card, t)).then((r) => r.face);
      else {
        // No ticket (practice): a local board, the result isn't saved.
        const local = localFaces(match.seed, cards);
        this.dealer = (card) => Promise.resolve(local[card]);
      }
      this.bots = botRaceFor('memory', match.seed, this.pairs(), this.pairs() * 2, match.levels);
    }
    this.refreshRacers(null);
    // Start counting only once the transition curtain is fully open, or "3" is spent behind it.
    void this.curtain
      .whenRevealed()
      .then(() => (this.destroyed ? undefined : this.firstTime('memory')))
      .then(() => {
        if (!this.destroyed) this.runCountdown();
      });
  }

  ngAfterViewInit(): void {
    this.resizeObserver = new ResizeObserver(() => this.fitCards());
    this.resizeObserver.observe(this.boardRef.nativeElement);
    this.fitCards();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearInterval(this.timer);
    this.timeouts.forEach(clearTimeout);
    this.resizeObserver?.disconnect();
    this.emotes.dispose();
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
      return;
    }
    this.startAt += performance.now() - this.pausedAt;
    this.paused.set(false);
    this.timer = setInterval(() => this.tick(), 100);
  }

  // ------------------------------------------------------------ cards

  isUp(i: number): boolean {
    return this.open().includes(i) || this.matched().has(i);
  }

  /** Turns a card up: its face comes from the server (which also logs the turn). */
  async flip(card: MemoryCard): Promise<void> {
    if (this.phase() !== 'playing' || this.paused() || this.isUp(card.index) || this.pending() === card.index) return;
    // Busy: keep the tap (the latest one) and play it as soon as the board is free.
    if (this.locked || this.flipping) {
      this.queued = card;
      return;
    }
    const t = performance.now() - this.startAt;
    this.flipping = true;
    this.pending.set(card.index);
    let face: number;
    try {
      face = await this.dealer(card.index, t);
    } catch (err) {
      this.flipping = false;
      this.pending.set(null);
      this.queued = null;
      this.showToast(errorMessage(err));
      return;
    }
    this.flipping = false;
    this.pending.set(null);
    if (this.phase() !== 'playing') return;
    this.faces.update((f) => f.map((v, i) => (i === card.index ? face : v)));
    const open = [...this.open(), card.index];
    this.open.set(open);
    this.sound.pickUp();
    if (open.length < 2) {
      this.playQueued();
      return;
    }

    this.moves.update((m) => m + 1);
    const [a, b] = open;
    const faces = this.faces();
    if (faces[a] === faces[b]) {
      const next = new Set(this.matched());
      next.add(a).add(b);
      this.matched.set(next);
      this.open.set([]);
      this.sound.join();
      if (next.size === this.deck().length) this.finish();
      else this.playQueued();
    } else {
      this.locked = true;
      this.timeouts.push(
        setTimeout(() => {
          this.open.set([]);
          this.locked = false;
          this.playQueued();
        }, MISMATCH_MS),
      );
    }
  }

  private playQueued(): void {
    const card = this.queued;
    this.queued = null;
    if (card) void this.flip(card);
  }

  /** Largest card (3:4) that lets the whole grid fit the board area. */
  private fitCards(): void {
    const el = this.boardRef?.nativeElement;
    if (!el) return;
    const g = bestGrid(this.size().cards, el.clientWidth, el.clientHeight, GAP);
    this.cols.set(g.cols);
    // Never edge to edge: at most 92% of the space, and never huge.
    this.cardW.set(Math.max(40, Math.floor(Math.min(g.cardW, 160) * 0.92)));
  }

  // ------------------------------------------------------------ match flow

  home(): void {
    this.router.navigate(this.daily ? ['/gunun-oyunu'] : ['/oyun', 'memory']);
  }

  lobby(): void {
    this.router.navigate(['/']);
  }

  async playAgain(): Promise<void> {
    const { seed: _old, ...params } = this.route.snapshot.queryParams;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/hafiza'], { queryParams: params }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  private runCountdown(): void {
    // The match music starts with the countdown (not behind the tutorial or loading).
    this.sound.music('match');
    const steps = ['HAZIR', '5', '4', '3', '2', '1', 'BAŞLA!'];
    steps.forEach((label, i) =>
      this.timeouts.push(
        setTimeout(() => {
          this.countdown.set(label);
          if (i === 0) this.sound.matchIntro();
          else this.sound.countdown(i === steps.length - 1);
          if (i === steps.length - 1) this.begin();
        }, i === 0 ? 0 : READY_MS + (i - 1) * 800),
      ),
    );
  }

  private begin(): void {
    if (this.daily) this.daily.start();
    this.phase.set('playing');
    this.startAt = performance.now();
    this.startedAt = new Date();
    this.timer = setInterval(() => this.tick(), 100);
  }

  private tick(): void {
    // Today's attempt was refused by the server: stop the board, the result card explains why.
    if (this.daily?.failed()) {
      clearInterval(this.timer);
      this.phase.set('finished');
      return;
    }
    const now = performance.now() - this.startAt;
    this.elapsed.set(now);
    this.bots?.update(now);
    this.refreshRacers(null);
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
    const timeMs = performance.now() - this.startAt;
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(timeMs);
    const placement = standings.findIndex((r) => r.isPlayer) + 1;
    this.phase.set('finished');
    // The server already has every flip: they are the proof of the solve.
    if (this.daily) this.daily.finish(timeMs, 0, this.moves());
    else this.submit(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        // The server's order, if it already answered; else ours (updated when it does).
        const saved = this.savedResult();
        const decided = saved ? serverStandings(saved, standings) : null;
        const place = decided && saved ? saved.placement : placement;
        if (place === 1 || this.daily) this.sound.win();
        else this.sound.lose();
        this.result.set({ placement: place, timeMs, standings: decided ?? standings });
      }, 900),
    );
  }

  private submit(standings: Racer[], timeMs: number): void {
    if (!this.ticketId) {
      this.save.set({ kind: 'error', message: translate('play.notSaved') });
      return;
    }
    this.api
      .submitMatch({
        ticketId: this.ticketId,
        gameType: 'memory',
        ranked: false,
        mode: this.size().cards,
        pieceCount: this.size().cards,
        seed: 0,
        picture: 'cards',
        startedAt: this.startedAt.toISOString(),
        stats: { moves: this.moves(), previewUsed: false, ghostUsed: false, edgesUsed: false },
        timeMs: Math.round(timeMs),
      })
      .subscribe({
        next: (res) => {
          this.save.set({ kind: 'saved', res });
          this.auth.setUser(res.user);
          // The server's order (it replayed the bots) is the one that counts.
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
      color: '#34d399',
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
