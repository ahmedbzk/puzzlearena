import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SoundService } from '../../core/services/sound.service';

/**
 * splash  – app start: panels closed, big logo + loading bar
 * closing – panels sliding in from left and right
 * closed  – panels meet in the middle, faint logo; the route swaps behind them
 * opening – panels slide back out
 * idle    – nothing on screen
 */
export type CurtainState = 'splash' | 'closing' | 'closed' | 'opening' | 'idle';

export const CLOSE_MS = 650;
export const OPEN_MS = 800;
const SPLASH_MIN_MS = 2000;
/** Panels stay shut a moment so the new screen can finish rendering behind them. */
const HOLD_MS = 300;

/** Paper-curtain transition between screens (and the splash screen on start-up). */
@Injectable({ providedIn: 'root' })
export class CurtainService {
  private sound = inject(SoundService);
  readonly state = signal<CurtainState>('splash');
  private closedAt = 0;
  private closing?: Promise<void>;
  private splashUntil = performance.now() + SPLASH_MIN_MS;
  /** Timers of the reveal in progress; a new navigation cancels them. */
  private openTimers: ReturnType<typeof setTimeout>[] = [];
  /** Callers waiting for the new screen to be fully visible. */
  private revealWaiters: (() => void)[] = [];

  /**
   * Resolves once the curtain is fully open, so the screen is really visible.
   * Match countdowns wait for this; otherwise "3" plays behind the panels.
   */
  whenRevealed(): Promise<void> {
    if (this.state() === 'idle') return Promise.resolve();
    return new Promise((resolve) => this.revealWaiters.push(resolve));
  }

  /** Resolves once the panels fully cover the screen. */
  close(): Promise<void> {
    // A reveal still pending (or mid-animation) must not finish behind the new navigation.
    this.cancelOpen();
    const s = this.state();
    if (s === 'splash' || s === 'closed') return Promise.resolve();
    if (s === 'closing' && this.closing) return this.closing;
    this.state.set('closing');
    this.sound.swoosh();
    this.closing = new Promise((resolve) =>
      setTimeout(() => {
        this.state.set('closed');
        this.closedAt = performance.now();
        resolve();
      }, CLOSE_MS),
    );
    return this.closing;
  }

  /** Called when navigation finished: reveal the new screen. */
  open(): void {
    const s = this.state();
    if (s === 'idle' || s === 'opening') return;
    if (s === 'closing') {
      void this.closing?.then(() => this.open());
      return;
    }
    const wait =
      s === 'splash'
        ? Math.max(0, this.splashUntil - performance.now())
        : Math.max(0, HOLD_MS - (performance.now() - this.closedAt));
    this.cancelOpen();
    this.openTimers.push(
      setTimeout(() => {
        this.state.set('opening');
        if (s !== 'splash') this.sound.swoosh();
        this.openTimers.push(
          setTimeout(() => {
            this.state.set('idle');
            const waiters = this.revealWaiters;
            this.revealWaiters = [];
            waiters.forEach((w) => w());
          }, OPEN_MS),
        );
      }, wait),
    );
  }

  private cancelOpen(): void {
    this.openTimers.forEach(clearTimeout);
    this.openTimers = [];
  }
}

/** Match screens: the curtain only plays when entering or leaving one of these. */
const MATCH_PATHS = ['play', 'arena', 'hafiza', 'sudoku', 'tekrar'];
const isMatchUrl = (url: string): boolean => MATCH_PATHS.includes(url.replace(/^\/+/, '').split(/[/?#]/)[0]);

/**
 * Route guard: closes the curtain before a match screen is entered or left, so the
 * big switch feels deliberate. Moving between menu screens is instant (no curtain).
 */
export const curtainGuard: CanActivateFn = async (route) => {
  const curtain = inject(CurtainService);
  const from = inject(Router).url;
  const to = route.pathFromRoot.map((r) => r.url.map((u) => u.path).join('/')).filter(Boolean).join('/');
  if (curtain.state() === 'splash' || isMatchUrl(from) || isMatchUrl(to)) await curtain.close();
  return true;
};
