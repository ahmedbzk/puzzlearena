import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'pa.haptics';

/** Named vibration patterns (milliseconds: buzz, pause, buzz …). */
const PATTERNS = {
  /** A piece snaps in / a cell is right / a pair is found. */
  tap: 12,
  /** A wrong move. */
  error: [30, 40, 30],
  /** Countdown "go". */
  go: 40,
  /** Won the match. */
  win: [40, 60, 40, 60, 120],
  /** Coins / XP counting up on the result screen. */
  tick: 6,
  /** Level up or a new league. */
  celebrate: [60, 50, 60, 50, 160],
} as const;

export type HapticKind = keyof typeof PATTERNS;

/**
 * Short vibrations on phones (Android browsers / installed app; iOS Safari has no vibration API).
 * The switch is per device, so it lives in localStorage and not on the account.
 */
@Injectable({ providedIn: 'root' })
export class HapticsService {
  /** The device can vibrate at all (otherwise the setting is hidden). */
  readonly supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  readonly enabled = signal(readEnabled());
  private lastAt = 0;

  toggle(): void {
    const next = !this.enabled();
    this.enabled.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      /* private mode */
    }
    if (next) this.play('go');
  }

  play(kind: HapticKind): void {
    if (!this.supported || !this.enabled()) return;
    // Browsers refuse (and log an error) until the page has been tapped once.
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) return;
    // Rapid taps (counting numbers) would turn into one long buzz: keep them apart.
    const now = performance.now();
    if (kind === 'tick' && now - this.lastAt < 60) return;
    this.lastAt = now;
    try {
      navigator.vibrate(PATTERNS[kind] as number | number[]);
    } catch {
      /* blocked until the first tap on some browsers */
    }
  }
}

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}
