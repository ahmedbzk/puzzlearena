import { MatchPauseComponent } from '../../shared/match-pause.component';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, SubmitMatchResponse, errorMessage } from '../../core/api/api.service';
import { formatTime } from '../../core/format';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { botLevel } from '../../core/play-modes';
import { BotRace, Racer } from '../../core/race/bot-race';
import { EmoteChannel } from '../../core/race/emote-channel';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { randomSeed } from '../../games/jigsaw/core/rng';
import { boxOf, colOf, createSudoku, peers, rowOf, sudokuLevel } from '../../games/sudoku/sudoku';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { FaceComponent } from '../../shared/faces/face.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';

type Phase = 'countdown' | 'playing' | 'finished';
type SaveState = { kind: 'saving' } | { kind: 'saved'; res: SubmitMatchResponse } | { kind: 'error'; message: string };

/** A wrong digit adds this much to your time. */
const PENALTY_MS = 10_000;

/** Sudoku race: same board for everyone (same seed), fill it correctly first. */
@Component({
  selector: 'app-sudoku-play',
  standalone: true,
  imports: [MatchPauseComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, TranslatePipe],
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

  readonly phase = signal<Phase>('countdown');
  readonly countdown = signal('3');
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
  readonly medal = (place: number): string => ['🥇', '🥈', '🥉'][place - 1] ?? '🏅';

  private solution: number[] = [];
  private seed = 0;
  private bots?: BotRace;
  private startAt = 0;
  private penalty = 0;
  private moves = 0;
  private startedAt = new Date();
  private timer?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private announced = new Set<string>();
  private destroyed = false;

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    this.level.set(sudokuLevel(Number(q.get('zor')) || 35));
    this.seed = Number(q.get('seed')) || randomSeed();
    const { puzzle, solution } = createSudoku(this.seed, this.level().empty);
    this.solution = solution;
    this.values.set([...puzzle]);
    this.given.set(puzzle.map((v) => v !== 0));

    const rivals = Math.min(3, Math.max(1, Number(q.get('rakip')) || 3));
    const speed = botLevel(q.get('zorluk')).speed * this.level().botPace;
    this.bots = new BotRace(this.seed, this.level().empty, rivals, speed);
    this.refreshRacers(null);
    void this.curtain.whenRevealed().then(() => {
      if (!this.destroyed) this.runCountdown();
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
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
      if (this.phase() !== 'playing') return;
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
      this.sound.board();
      this.showToast(`❌ ${d} buraya olmaz · +10 sn ceza`);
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
    this.router.navigate(['/oyun', 'sudoku']);
  }

  playAgain(): void {
    const params = this.route.snapshot.queryParams;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/sudoku'], { queryParams: { ...params, seed: randomSeed() } }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  private runCountdown(): void {
    const steps = ['3', '2', '1', 'BAŞLA!'];
    steps.forEach((label, i) =>
      this.timeouts.push(
        setTimeout(() => {
          this.countdown.set(label);
          this.sound.countdown(i === steps.length - 1);
          if (i === steps.length - 1) this.begin();
        }, i * 800),
      ),
    );
  }

  private begin(): void {
    this.phase.set('playing');
    this.selected.set(this.values().findIndex((v) => !v));
    this.startAt = performance.now();
    this.startedAt = new Date();
    this.timer = setInterval(() => this.tick(), 100);
  }

  private now(): number {
    return performance.now() - this.startAt + this.penalty;
  }

  private tick(): void {
    const now = this.now();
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
    const timeMs = this.now();
    this.elapsed.set(timeMs);
    this.bots?.update(timeMs);
    const standings = this.refreshRacers(timeMs);
    const placement = standings.findIndex((r) => r.isPlayer) + 1;
    this.phase.set('finished');
    this.selected.set(null);
    this.submit(standings, timeMs);
    this.timeouts.push(
      setTimeout(() => {
        if (placement === 1) this.sound.win();
        else this.sound.lose();
        this.result.set({ placement, timeMs, standings });
      }, 900),
    );
  }

  private submit(standings: Racer[], timeMs: number): void {
    const empty = this.level().empty;
    this.api
      .submitMatch({
        gameType: 'sudoku',
        ranked: false,
        mode: empty,
        pieceCount: empty,
        seed: this.seed,
        picture: 'sudoku',
        startedAt: this.startedAt.toISOString(),
        stats: { moves: this.moves, previewUsed: false, ghostUsed: false, edgesUsed: false },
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
}
