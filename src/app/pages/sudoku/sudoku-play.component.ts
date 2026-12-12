import { MatchTutorialComponent, TUTORIALS, TutorialStep, dailyTutorial, markTutorialSeen, needsTutorial } from '../../shared/match-tutorial.component';
import { MatchPauseComponent } from '../../shared/match-pause.component';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { lobbyBots, serverStandings, startBotMatch } from '../../core/race/bot-match';
import { BotRace, Racer, botRaceFor } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';

import { boxOf, colOf, createSudoku, peers, rowOf, sudokuLevel } from '../../games/sudoku/sudoku';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { DailyChallengeService, DailyRunner } from '../../core/services/daily-challenge.service';
import { DailyResultComponent } from '../../shared/daily-result.component';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { MedalComponent } from '../../shared/medal.component';
import { MatchRewardsComponent } from '../../shared/match-rewards.component';
import { IdleWatch, graceAfterWinner } from '../../core/race/idle-watch';
import { MatchAlertsComponent } from '../../shared/match-alerts.component';

type Phase = 'countdown' | 'playing' | 'finished';
type SaveState = { kind: 'saving' } | { kind: 'saved'; res: SubmitMatchResponse } | { kind: 'error'; message: string };

/** A wrong digit adds this much to your time. */
const PENALTY_MS = 10_000;

/** Sudoku race: same board for everyone (same seed), fill it correctly first. */
/** How long "Get ready" stays up (the board wiggles meanwhile) before 5-4-3-2-1. */
const READY_MS = 1600;

@Component({
  selector: 'app-sudoku-play',
  standalone: true,
  imports: [MatchAlertsComponent, GameIconComponent, MatchTutorialComponent, MatchPauseComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, TranslatePipe, DailyResultComponent, IconsPipe, MedalComponent, MatchRewardsComponent],
  templateUrl: './sudoku-play.component.html',
  styleUrls: ['../play/play.component.scss', './sudoku-play.component.scss'],
})
export class SudokuPlayComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private api = inject(ApiService);
  readonly auth = inject(AuthService);
  readonly sound = inject(SoundService);
  private curtain = inject(CurtainService);
  private dailyChallenge = inject(DailyChallengeService);
  /** "Günün Oyunu" attempt: no bots, no pause, timed and ranked by the server. */
  daily: DailyRunner | null = null;

  readonly phase = signal<Phase>('countdown');
  readonly countdown = signal('HAZIR');
  readonly level = signal(sudokuLevel(35));
  /** Givens + correct entries (0 = empty). */
  readonly values = signal<number[]>(new Array(81).fill(0));
  /** Pencil marks per cell (bit d = digit d). */
  readonly notes = signal<number[]>(new Array(81).fill(0));
  readonly given = signal<boolean[]>(new Array(81).fill(false));
  readonly selected = signal<number | null>(null);
  readonly noteMode = signal(false);
  /** Cell that just got a wrong digit (flashes red). */
  readonly wrong = signal<{ cell: number; digit: number } | null>(null);
  readonly mistakes = signal(0);
  readonly filled = signal(0);
  readonly elapsed = signal(0);
  readonly racers = signal<Racer[]>([]);
  readonly toast = signal<string | null>(null);
  readonly result = signal<{ placement: number; timeMs: number; standings: Racer[] } | null>(null);
  readonly save = signal<SaveState>({ kind: 'saving' });
  /** The match ended without the player finishing (idle too long / every bot done): the reason's text key. */
  readonly forfeitNote = signal<string | null>(null);
  /** Idle help: this empty cell gets a yellow frame, its digit's key too. */
  readonly hintCell = signal<number | null>(null);
  readonly hintDigit = computed(() => {
    const c = this.hintCell();
    return c === null ? null : this.solution[c];
  });
  private idle?: IdleWatch;
  /** After the first bot finished: how long the player has left (null: nobody finished yet). */
  readonly graceLeft = signal<number | null>(null);
  /** The AFK warning's countdown (null: no warning up). */
  readonly idleLeft = signal<number | null>(null);
  readonly emotes = new EmoteChannel();

  readonly cells = Array.from({ length: 81 }, (_, i) => i);
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  readonly progress = computed(() => this.filled() / this.level().empty);
  readonly timeText = computed(() => formatTime(this.elapsed()));
  /** How many of each digit are still missing (the pad shows it). */
  readonly remaining = computed(() => {
    const left = new Array(10).fill(9);
    for (const v of this.values()) if (v) left[v]--;
    return left;
  });
  readonly selectedValue = computed(() => {
    const s = this.selected();
    return s === null ? 0 : this.values()[s];
  });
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

  private solution: number[] = [];
  private seed = 0;
  private ticketId: string | null = null;
  private bots?: BotRace;
  private startAt = 0;
  private penalty = 0;
  private moves = 0;
  private startedAt = new Date();
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private announced = new Set<string>();
  private destroyed = false;

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('gunluk')) {
      this.daily = this.dailyChallenge.takeRunner('sudoku');
      if (!this.daily) {
        this.router.navigate(['/gunun-oyunu']);
        return;
      }
    }
    this.level.set(sudokuLevel(this.daily?.challenge.size ?? (Number(q.get('zor')) || 35)));
    if (this.daily) this.seed = this.daily.challenge.seed;
    else {
      // The server picks the board and keeps the bots' levels (bot matches are practice: no energy, no reward).
      const match = await startBotMatch(this.api, this.auth.loggedIn(), 'sudoku', this.level().empty, lobbyBots(q.get('rakip'), q.get('zorluk')), (r) => this.auth.setUser(r.user));
      if (this.destroyed) return;
      if (match.error) this.showToast(match.error);
      this.seed = match.seed;
      this.ticketId = match.ticketId;
      this.bots = botRaceFor('sudoku', match.seed, this.level().empty, this.level().empty, match.levels);
    }
    const { puzzle, solution } = createSudoku(this.seed, this.level().empty);
    this.solution = solution;
    this.values.set([...puzzle]);
    this.given.set(puzzle.map((v) => v !== 0));
    this.refreshRacers(null);
    void this.curtain
      .whenRevealed()
      .then(() => (this.destroyed ? undefined : this.firstTime('sudoku')))
      .then(() => {
        if (!this.destroyed) this.runCountdown();
      });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.idle?.destroy();
    clearInterval(this.timer);
    this.timeouts.forEach(clearTimeout);
    this.emotes.dispose();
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

  // ------------------------------------------------------------ board

  /** Highlight: same row/column/box as the selected cell, or the same digit. */
  cellClass(i: number): Record<string, boolean> {
    const s = this.selected();
    const v = this.values()[i];
    const sameArea = s !== null && (rowOf(i) === rowOf(s) || colOf(i) === colOf(s) || boxOf(i) === boxOf(s));
    const w = this.wrong();
    return {
      given: this.given()[i],
      sel: s === i,
      area: sameArea && s !== i,
      same: !!v && v === this.selectedValue() && s !== i,
      bad: w?.cell === i,
      hint: this.hintCell() === i,
      // thick lines between the 3×3 boxes
      bt: rowOf(i) % 3 === 0,
      bl: colOf(i) % 3 === 0,
      bb: rowOf(i) === 8,
      br: colOf(i) === 8,
    };
  }

  hasNote(i: number, d: number): boolean {
    return (this.notes()[i] & (1 << d)) !== 0;
  }

  select(i: number): void {
    if (this.phase() !== 'playing') return;
    this.selected.set(i);
  }

  /** Put a digit (or a pencil mark) in the selected cell. */
  input(d: number): void {
    const i = this.selected();
    if (this.phase() !== 'playing' || this.paused() || i === null || this.given()[i] || this.values()[i]) return;
    if (this.noteMode()) {
      const notes = [...this.notes()];
      notes[i] ^= 1 << d;
      this.notes.set(notes);
      this.sound.pickUp();
      return;
    }
    this.moves++;
    if (this.solution[i] === d) {
      const values = [...this.values()];
      values[i] = d;
      this.values.set(values);
      // The digit can't be a pencil mark of its row/column/box any more.
      const notes = [...this.notes()];
      notes[i] = 0;
      for (const p of peers(i)) notes[p] &= ~(1 << d);
      this.notes.set(notes);
      this.filled.update((n) => n + 1);
      this.sound.join();
      if (this.filled() === this.level().empty) this.finish();
    } else {
      this.mistakes.update((n) => n + 1);
      this.penalty += PENALTY_MS;
      this.wrong.set({ cell: i, digit: d });
      this.sound.wrong();
      this.showToast(translate('play.sudokuWrong', { d }));
      this.timeouts.push(setTimeout(() => this.wrong.set(null), 700));
    }
  }

  erase(): void {
    const i = this.selected();
    if (i === null || this.given()[i]) return;
    const notes = [...this.notes()];
    notes[i] = 0;
    this.notes.set(notes);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (this.phase() !== 'playing' || this.paused()) return;
    const s = this.selected() ?? 40;
    if (/^[1-9]$/.test(e.key)) return this.input(Number(e.key));
    switch (e.key) {
      case 'ArrowUp':
        this.selected.set(s >= 9 ? s - 9 : s);
        break;
      case 'ArrowDown':
        this.selected.set(s < 72 ? s + 9 : s);
        break;
      case 'ArrowLeft':
        this.selected.set(s % 9 ? s - 1 : s);
        break;
      case 'ArrowRight':
        this.selected.set(s % 9 < 8 ? s + 1 : s);
        break;
      case 'Backspace':
      case 'Delete':
        this.erase();
        break;
      case 'n':
      case 'N':
        this.noteMode.update((v) => !v);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  sendEmote(emoji: string): void {
    this.emotes.show('me', emoji);
    this.emotes.playerSent(this.bots?.racers.filter((b) => b.finishedAt === null) ?? []);
  }

  // ------------------------------------------------------------ match flow

  home(): void {
    this.router.navigate(this.daily ? ['/gunun-oyunu'] : ['/oyun', 'sudoku']);
  }

  lobby(): void {
    this.router.navigate(['/']);
  }

  async playAgain(): Promise<void> {
    const { seed: _old, ...params } = this.route.snapshot.queryParams;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/sudoku'], { queryParams: params }));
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
    this.selected.set(this.values().findIndex((v) => !v));
    this.startAt = performance.now();
    this.startedAt = new Date();
    this.timer = setInterval(() => this.tick(), 100);
    // AFK rule: hint after 10 s, out (last place) after 40 s without a touch. Not in Günün Oyunu.
    if (!this.daily) {
      this.idle = new IdleWatch({
        hint: () => this.showHint(),
        clear: () => this.hintCell.set(null),
        out: () => this.forfeit('idle.out'),
      });
    }
  }

  /** Picks an empty cell, preferring one whose digit is already forced (fewest candidates). */
  private showHint(): void {
    const values = this.values();
    let best: number | null = null;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      const seen = new Set<number>();
      for (let j = 0; j < 81; j++) {
        if (values[j] && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) seen.add(values[j]);
      }
      const count = 9 - seen.size;
      if (count < bestCount) {
        bestCount = count;
        best = i;
      }
    }
    this.hintCell.set(best);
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
    this.hintCell.set(null);
    this.selected.set(null);
    const timeMs = this.elapsed();
    const standings = this.refreshRacers(null);
    const me = standings.find((r) => r.isPlayer)!;
    // Idle / everyone else done: last. Time up: unfinished players by progress.
    const ordered = asLast ? [...standings.filter((r) => !r.isPlayer), me] : standings;
    const placement = ordered.indexOf(me) + 1;
    this.racers.set(ordered);
    this.phase.set('finished');
    this.forfeitNote.set(note);
    this.sound.matchOver(placement);
    this.result.set({ placement, timeMs, standings: ordered });
  }


  private now(): number {
    return performance.now() - this.startAt + this.penalty;
  }

  private tick(): void {
    // Today's attempt was refused by the server: stop the board, the result card explains why.
    if (this.daily?.failed()) {
      clearInterval(this.timer);
      this.phase.set('finished');
      return;
    }
    const now = this.now();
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
    this.hintCell.set(null);
    const timeMs = this.now();
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(timeMs);
    const placement = standings.findIndex((r) => r.isPlayer) + 1;
    this.phase.set('finished');
    this.selected.set(null);
    if (this.daily) this.daily.finish(timeMs, this.mistakes(), this.moves, { grid: this.values() });
    else this.submit(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        // The server's order, if it already answered; else ours (updated when it does).
        const saved = this.savedResult();
        const decided = saved ? serverStandings(saved, standings) : null;
        const place = decided && saved ? saved.placement : placement;
        this.sound.matchOver(this.daily ? 1 : place);
        this.result.set({ placement: place, timeMs, standings: decided ?? standings });
      }, 900),
    );
  }

  private submit(standings: Racer[], timeMs: number): void {
    if (!this.ticketId) {
      this.save.set({ kind: 'error', message: translate('play.notSaved') });
      return;
    }
    const empty = this.level().empty;
    this.api
      .submitMatch({
        ticketId: this.ticketId,
        gameType: 'sudoku',
        ranked: false,
        mode: empty,
        pieceCount: empty,
        seed: this.seed,
        picture: 'sudoku',
        startedAt: this.startedAt.toISOString(),
        stats: { moves: this.moves, previewUsed: false, ghostUsed: false, edgesUsed: false, mistakes: this.mistakes() },
        timeMs: Math.round(timeMs),
        // Proof of the solve: the server checks it against its own board.
        grid: this.values(),
      })
      .subscribe({
        next: (res) => {
          this.save.set({ kind: 'saved', res });
          this.auth.setUser(res.user);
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
      color: '#38bdf8',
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
    this.timeouts.push(setTimeout(() => this.toast.set(null), 2200));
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
