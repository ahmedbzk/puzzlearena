import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn } from '@angular/router';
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

  /** Resolves once the panels fully cover the screen. */
  close(): Promise<void> {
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
    setTimeout(() => {
      this.state.set('opening');
      if (s !== 'splash') this.sound.swoosh();
      setTimeout(() => this.state.set('idle'), OPEN_MS);
    }, wait);
  }
}

/** Route guard: close the curtain before the new page is shown (no abrupt cut). */
export const curtainGuard: CanActivateFn = async () => {
  await inject(CurtainService).close();
  return true;
};
