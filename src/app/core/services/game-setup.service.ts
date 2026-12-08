import { Injectable, signal } from '@angular/core';
import { localized } from '../i18n/i18n.service';

export interface GameMode {
  pieces: number;
  name: string;
  hint: string;
  tier: 'easy' | 'normal' | 'hard' | 'epic';
  /** Ranked is limited to modes that fit in one sitting (mirrors the server rule). */
  rankedAllowed: boolean;
}

export const GAME_MODES: GameMode[] = (
  [
  { pieces: 24, name: 'Isınma', hint: '~2 dk', tier: 'easy', rankedAllowed: true },
  { pieces: 48, name: 'Hızlı', hint: '~5 dk', tier: 'easy', rankedAllowed: true },
  { pieces: 100, name: 'Standart', hint: '~12 dk', tier: 'normal', rankedAllowed: true },
  { pieces: 300, name: 'Zor', hint: '~35 dk', tier: 'hard', rankedAllowed: true },
  { pieces: 500, name: 'Uzman', hint: '~1 sa', tier: 'hard', rankedAllowed: false },
  { pieces: 1000, name: 'Maraton', hint: '2 sa+', tier: 'epic', rankedAllowed: false },
  ] as GameMode[]
).map((m) => localized(m, { name: `mode.${m.pieces}.name`, hint: `mode.${m.pieces}.hint` }));

/**
 * Holds choices that can't travel in the URL (an uploaded image).
 * Will later also hold the matchmaking/lobby state.
 */
@Injectable({ providedIn: 'root' })
export class GameSetupService {
  readonly customImage = signal<HTMLImageElement | null>(null);
  readonly customImageUrl = signal<string | null>(null);
  /** Password for the private room about to be made (kept out of the URL). */
  roomPassword: string | null = null;

  takeRoomPassword(): string | null {
    const p = this.roomPassword;
    this.roomPassword = null;
    return p;
  }

  async loadCustomImage(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      // Not a readable image: free the URL and let the caller show an error.
      URL.revokeObjectURL(url);
      throw e;
    }
    const old = this.customImageUrl();
    if (old) URL.revokeObjectURL(old);
    this.customImage.set(img);
    this.customImageUrl.set(url);
  }
}

