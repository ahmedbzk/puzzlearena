import { MatchTutorialComponent, TUTORIALS, TutorialStep, dailyTutorial, markTutorialSeen, needsTutorial } from '../../shared/match-tutorial.component';
import { EnergyService } from '../../core/services/energy.service';
import { MatchPauseComponent } from '../../shared/match-pause.component';
import { botSpeeds } from '../../core/play-modes';
import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { BotRace, Racer } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { MemoryCard, createDeck, deckSize } from '../../games/memory/memory-deck';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { DailyChallengeService, DailyRunner } from '../../core/services/daily-challenge.service';
import { DailyResultComponent } from '../../shared/daily-result.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';

type Phase = 'countdown' | 'playing' | 'finished';
type SaveState =
  | { kind: 'saving' }
  | { kind: 'saved'; res: SubmitMatchResponse }
  | { kind: 'error'; message: string };

const MISMATCH_MS = 750;
const GAP = 10;

/** Memory cards race: same shuffled deck for everyone, find all pairs first. */
@Component({
  selector: 'app-memory-play',
  standalone: true,
  imports: [GameIconComponent, MatchTutorialComponent, MatchPauseComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, TranslatePipe, DailyResultComponent, IconsPipe, MedalComponent],
  templateUrl: './memory-play.component.html',
  styleUrls: ['../play/play.component.scss', './memory-play.component.scss'],
})
export class MemoryPlayComponent implements OnInit, AfterViewInit, OnDestroy {
  private energy = inject(EnergyService);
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
  readonly countdown = signal('5');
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

  private seed = 0;
  private bots?: BotRace;
  private startAt = 0;
  private startedAt = new Date();
  private locked = false;
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private announced = new Set<string>();
  private resizeObserver?: ResizeObserver;

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('gunluk')) {
      this.daily = this.dailyChallenge.takeRunner('memory');
      if (!this.daily) {
        this.router.navigate(['/gunun-oyunu']);
        return;
      }
    }
    this.size.set(deckSize(this.daily?.challenge.size ?? (Number(q.get('kart')) || 16)));
    this.seed = this.daily?.challenge.seed ?? (Number(q.get('seed')) || randomSeed());
    // Bot matches are always unranked; an old link with ranked=1 must not lose the result.
    this.ranked.set(false);

    const u = this.auth.user();
    if (this.ranked() && !this.auth.restoring() && (!u || !u.games.memory.rankedUnlocked || !this.size().rankedAllowed)) {
      this.router.navigate(['/oyun', 'memory']);
      return;
    }

    this.deck.set(createDeck(this.seed, this.size().cards));
    const speed = this.ranked() ? Math.min(1.2, Math.max(0.75, 1000 / (u?.games.memory.rating ?? 1000))) : 1;
    const rivals = this.daily ? 0 : Math.min(3, Math.max(1, Number(q.get('rakip')) || 3));
    this.bots = new BotRace(this.seed, this.pairs(), rivals, speed, botSpeeds(q.get('zorluk')));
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

  /** Every turn's two cards, in order: the Günün Oyunu server replays it to check the board was cleared. */
  private flipLog: number[][] = [];

  flip(card: MemoryCard): void {
    if (this.phase() !== 'playing' || this.paused() || this.locked || this.isUp(card.index)) return;
    const open = [...this.open(), card.index];
    this.open.set(open);
    this.sound.pickUp();
    if (open.length < 2) return;
    this.flipLog.push([open[0], open[1]]);

    this.moves.update((m) => m + 1);
    const [a, b] = open.map((i) => this.deck()[i]);
    if (a.pairId === b.pairId) {
      const next = new Set(this.matched());
      next.add(a.index).add(b.index);
      this.matched.set(next);
      this.open.set([]);
      this.sound.join();
      if (next.size === this.deck().length) this.finish();
    } else {
      this.locked = true;
      this.timeouts.push(
        setTimeout(() => {
          this.open.set([]);
          this.locked = false;
        }, MISMATCH_MS),
      );
    }
  }

  /** Largest card (3:4) that lets the whole grid fit the board area. */
  private fitCards(): void {
    const el = this.boardRef?.nativeElement;
    if (!el) return;
    const { cols, rows } = this.size();
    const w = (el.clientWidth - (cols - 1) * GAP) / cols;
    const h = (el.clientHeight - (rows - 1) * GAP) / rows;
    // Never edge to edge: at most 92% of the space, and never huge.
    this.cardW.set(Math.max(40, Math.floor(Math.min(w, h * 0.75, 130) * 0.92)));
  }

  // ------------------------------------------------------------ match flow

  home(): void {
    this.router.navigate(this.daily ? ['/gunun-oyunu'] : ['/oyun', 'memory']);
  }

  lobby(): void {
    this.router.navigate(['/']);
  }

  async playAgain(): Promise<void> {
    if (!(await this.energy.gate('memory'))) return;
    const params = this.route.snapshot.queryParams;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/hafiza'], { queryParams: { ...params, seed: randomSeed() } }));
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
        }, i * 800),
      ),
    );
  }

/** Energy is spent when the match starts (leaving early still costs it); the result uses this ticket. */
  private ticket?: Promise<string | undefined>;
  private takeTicket(): void {
    this.ticket = new Promise((resolve) =>
      this.api.startMatch('memory', this.size().cards).subscribe({
        next: (r) => {
          this.auth.setUser(r.user);
          resolve(r.ticketId);
        },
        // No ticket (mode closed, offline…): say why; the result will not be saved.
        error: (err) => {
          this.showToast(errorMessage(err));
          resolve(undefined);
        },
      }),
    );
  }

  private begin(): void {
    if (this.daily) this.daily.start();
    else this.takeTicket();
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
    if (this.daily) this.daily.finish(timeMs, 0, this.moves(), { flips: this.flipLog });
    else this.submit(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        if (placement === 1 || this.daily) this.sound.win();
        else this.sound.lose();
        this.result.set({ placement, timeMs, standings });
      }, 900),
    );
  }

  private submit(standings: Racer[], timeMs: number): void {
    void (this.ticket ?? Promise.resolve(undefined)).then((ticketId) =>
      this.api
      .submitMatch({
        ticketId,
        gameType: 'memory',
        ranked: this.ranked(),
        mode: this.size().cards,
        pieceCount: this.size().cards,
        seed: this.seed,
        picture: 'cards',
        startedAt: this.startedAt.toISOString(),
        stats: { moves: this.moves(), previewUsed: false, ghostUsed: false, edgesUsed: false },
        standings: standings.map((r) => ({
          isPlayer: r.isPlayer,
          name: r.name,
          avatar: r.avatar,
          finishedAt: r.isPlayer ? Math.round(timeMs) : r.finishedAt === null ? null : Math.round(r.finishedAt),
          progress: Math.min(1, Math.max(0, r.progress)),
        })),
      })
      .subscribe({
        next: (res) => {
          this.save.set({ kind: 'saved', res });
          this.auth.setUser(res.user);
        },
        error: (err) => this.save.set({ kind: 'error', message: errorMessage(err) }),
      }),
    );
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
    if (this.daily || !needsTutorial(game, uid)) return Promise.resolve();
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
