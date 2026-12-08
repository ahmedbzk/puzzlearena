import { Injectable, signal } from '@angular/core';

/**
 * loading – logo, floating puzzle pieces, the 2x2 piece loader
 * hello   – the same screen turns into "Hoş geldin, <name>!" with the avatar
 * leaving – a growing round hole reveals the screen underneath
 * off     – nothing on screen
 */
export type SplashPhase = 'loading' | 'hello' | 'leaving' | 'off';

/** Shortest time the loader stays up, so it never just flickers. */
export const SPLASH_MIN_MS = 2800;
export const HELLO_MS = 2600;
export const LEAVE_MS = 1100;

/**
 * The loading screen shown on app start and right after signing in. It stays until the
 * next screen has rendered behind it, greets the player, then opens onto that screen.
 */
@Injectable({ providedIn: 'root' })
export class SplashService {
  readonly phase = signal<SplashPhase>('loading');
  /** Bumped on every start(), so the component knows a fresh navigation is awaited. */
  readonly run = signal(0);
  shownAt = performance.now();
  private goneWaiters: (() => void)[] = [];

  /** Sign-in pressed: cover the auth screen while the request and the lobby load. */
  start(): void {
    this.shownAt = performance.now();
    this.phase.set('loading');
    this.run.update((n) => n + 1);
  }

  /** Sign-in failed: back to the form. */
  cancel(): void {
    if (this.phase() === 'off') return;
    this.phase.set('off');
    this.flush();
  }

  /** Resolves once the loading screen is fully gone. */
  whenGone(): Promise<void> {
    if (this.phase() === 'off') return Promise.resolve();
    return new Promise((resolve) => this.goneWaiters.push(resolve));
  }

  setPhase(p: SplashPhase): void {
    this.phase.set(p);
    if (p === 'off') this.flush();
  }

  private flush(): void {
    const w = this.goneWaiters;
    this.goneWaiters = [];
    w.forEach((f) => f());
  }
}
