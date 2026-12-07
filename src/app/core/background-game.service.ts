import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { GameId } from './api/api.service';

/**
 * Which game the menu background should hint at when the URL doesn't say it
 * (a match result, today's daily game). Pages call use() and it clears itself
 * when the page goes away.
 */
@Injectable({ providedIn: 'root' })
export class BackgroundGameService {
  readonly game = signal<GameId | null>(null);

  /** Call from a page's injection context; the hint is cleared when the page is destroyed. */
  bindTo(destroyRef: DestroyRef): (game: GameId | null | undefined) => void {
    destroyRef.onDestroy(() => this.game.set(null));
    return (game) => this.game.set(game ?? null);
  }
}

/** Shortcut for pages: `private setBgGame = useBackgroundGame();` then `this.setBgGame('memory')`. */
export function useBackgroundGame(): (game: GameId | null | undefined) => void {
  return inject(BackgroundGameService).bindTo(inject(DestroyRef));
}
