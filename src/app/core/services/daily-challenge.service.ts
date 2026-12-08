import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, DailyChallenge, DailyChallengeFinish, DailyChallengeState, GameId, errorMessage } from '../api/api.service';
import { AuthService } from './auth.service';

/** Route and query params of each game's play screen for today's board. */
export function dailyRoute(c: DailyChallenge): { path: string; query: Record<string, string | number> } {
  switch (c.game) {
    case 'sudoku':
      return { path: '/sudoku', query: { gunluk: 1 } };
    case 'memory':
      return { path: '/hafiza', query: { gunluk: 1 } };
    default:
      return { path: '/play', query: { gunluk: 1 } };
  }
}

export type DailyRunState =
  | { kind: 'starting' }
  | { kind: 'running' }
  | { kind: 'saving' }
  | { kind: 'saved'; res: DailyChallengeFinish }
  | { kind: 'error'; message: string };

/**
 * One "Günün Oyunu" attempt inside a play screen: the server clock starts with
 * the match (after the countdown) and the result goes to /daily-challenge/finish.
 */
export class DailyRunner {
  readonly state = signal<DailyRunState>({ kind: 'starting' });
  private started?: Promise<boolean>;

  constructor(
    readonly challenge: DailyChallenge,
    private api: ApiService,
    private auth: AuthService,
  ) {}

  /** Call when the player can start playing (end of the countdown). */
  start(): void {
    this.started = new Promise((resolve) =>
      this.api.startDailyChallenge().subscribe({
        next: () => {
          this.state.set({ kind: 'running' });
          resolve(true);
        },
        error: (err) => {
          this.state.set({ kind: 'error', message: errorMessage(err) });
          resolve(false);
        },
      }),
    );
  }

  /** The start was refused (e.g. today's attempt is already used): the board should stop. */
  failed(): boolean {
    return this.state().kind === 'error';
  }

  /** proof: the solved sudoku grid or the memory flip log, checked by the server. */
  finish(timeMs: number, mistakes: number, moves: number, proof: { grid?: number[]; flips?: number[][]; joins?: number[] } = {}): void {
    void (this.started ?? Promise.resolve(false)).then((ok) => {
      if (!ok) return;
      this.state.set({ kind: 'saving' });
      this.api.finishDailyChallenge({ timeMs: Math.round(timeMs), mistakes, moves, ...proof }).subscribe({
        next: (res) => {
          this.auth.setUser(res.user);
          this.state.set({ kind: 'saved', res });
        },
        error: (err) => this.state.set({ kind: 'error', message: errorMessage(err) }),
      });
    });
  }
}

/** Today's game: fetched for the lobby button and the Günün Oyunu screen, handed to the play screen. */
@Injectable({ providedIn: 'root' })
export class DailyChallengeService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly state = signal<DailyChallengeState | null>(null);
  /** Set when the player presses BAŞLA; a play screen opened any other way has no daily board. */
  private armed: DailyChallenge | null = null;

  load(): Promise<DailyChallengeState | null> {
    return new Promise((resolve) =>
      this.api.dailyChallenge().subscribe({
        next: (s) => {
          this.state.set(s);
          resolve(s);
        },
        error: () => resolve(null),
      }),
    );
  }

  /** Open today's board. The play screen takes seed/size from here, never from the URL. */
  play(c: DailyChallenge): void {
    this.armed = c;
    const r = dailyRoute(c);
    this.router.navigate([r.path], { queryParams: r.query });
  }

  /** For a play screen opened with ?gunluk=1: the runner, once. Null if the board wasn't armed. */
  takeRunner(game: GameId): DailyRunner | null {
    const c = this.armed;
    this.armed = null;
    if (!c || c.game !== game) return null;
    return new DailyRunner(c, this.api, this.auth);
  }
}
