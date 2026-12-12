/**
 * After the first finisher, the others get this long (scaled by the winner's time) before
 * the match closes. Same formula as the server (server/src/arena/arena.config.ts).
 */
export function graceAfterWinner(winnerMs: number): number {
  return Math.min(10 * 60_000, Math.max(45_000, Math.round(winnerMs * 0.6)));
}

/** No touch / key for this long: a yellow hint shows where something goes. */
export const IDLE_HINT_MS = 10_000;
/** …a warning that the match is about to end for the player. */
export const IDLE_WARN_MS = 30_000;
/** …and after 30 s more without a move the player is out (last place). */
export const IDLE_OUT_MS = 40_000;

export interface IdleHandlers {
  hint?: () => void;
  warn?: () => void;
  out: () => void;
  /** The player moved again: take the hint away. */
  clear?: () => void;
}

/**
 * AFK rule shared by every match screen. Any pointer or key press counts as activity;
 * call check() from the match clock with whether the clock is really running
 * (countdown, pause and the result screen don't count as idle time).
 */
export class IdleWatch {
  private last = performance.now();
  private stage = 0;
  private stopped = false;

  constructor(private h: IdleHandlers) {
    document.addEventListener('pointerdown', this.touch, true);
    document.addEventListener('keydown', this.touch, true);
  }

  readonly touch = (): void => {
    this.last = performance.now();
    if (this.stage > 0 && this.stage < 3) this.h.clear?.();
    if (this.stage < 3) this.stage = 0;
  };

  check(running: boolean): void {
    if (this.stopped) return;
    const now = performance.now();
    if (!running) {
      this.last = now;
      if (this.stage > 0 && this.stage < 3) this.h.clear?.();
      if (this.stage < 3) this.stage = 0;
      return;
    }
    const idle = now - this.last;
    if (this.stage < 1 && idle >= IDLE_HINT_MS) {
      this.stage = 1;
      this.h.hint?.();
    }
    if (this.stage < 2 && idle >= IDLE_WARN_MS) {
      this.stage = 2;
      this.h.warn?.();
    }
    if (this.stage < 3 && idle >= IDLE_OUT_MS) {
      this.stage = 3;
      this.h.out();
    }
  }

  /** While the "make a move" warning is up: ms until the player is out; otherwise null. */
  outIn(): number | null {
    if (this.stopped || this.stage !== 2) return null;
    return Math.max(0, IDLE_OUT_MS - (performance.now() - this.last));
  }

  destroy(): void {
    this.stopped = true;
    document.removeEventListener('pointerdown', this.touch, true);
    document.removeEventListener('keydown', this.touch, true);
  }
}
