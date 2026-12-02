import { signal } from '@angular/core';
import { Racer } from './bot-race';

const SHOW_MS = 2600;
const BOT_REPLIES = ['😄', '😂', '🔥', '😎', '🤝', '😭', '🤯'];
const BOT_CELEBRATIONS = ['🥳', '😎', '🔥', '👑'];

/**
 * Emote bubbles shown next to racers in the live standings.
 * Bots sometimes answer the player and celebrate when they finish,
 * so the feature already feels alive before real online matches.
 */
export class EmoteChannel {
  /** racer id → emoji currently shown. */
  readonly bubbles = signal<Record<string, string>>({});
  /** Pending timers only; each one removes itself when it fires. */
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;

  show(racerId: string, emoji: string): void {
    if (this.disposed) return;
    this.bubbles.update((b) => ({ ...b, [racerId]: emoji }));
    this.later(SHOW_MS, () => {
      this.bubbles.update((b) => {
        if (b[racerId] !== emoji) return b;
        const { [racerId]: _, ...rest } = b;
        return rest;
      });
    });
  }

  /** Player sent an emote: maybe one bot reacts a moment later. */
  playerSent(bots: Racer[]): void {
    if (bots.length === 0 || Math.random() > 0.45) return;
    const bot = bots[Math.floor(Math.random() * bots.length)];
    const emoji = BOT_REPLIES[Math.floor(Math.random() * BOT_REPLIES.length)];
    this.later(800 + Math.random() * 1200, () => this.show(bot.id, emoji));
  }

  botFinished(bot: Racer): void {
    if (Math.random() > 0.6) return;
    this.show(bot.id, BOT_CELEBRATIONS[Math.floor(Math.random() * BOT_CELEBRATIONS.length)]);
  }

  dispose(): void {
    this.disposed = true;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }

  private later(ms: number, fn: () => void): void {
    if (this.disposed) return;
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }
}
