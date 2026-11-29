import { Injectable, signal } from '@angular/core';

export interface GameMode {
  pieces: number;
  name: string;
  hint: string;
  tier: 'easy' | 'normal' | 'hard' | 'epic';
  /** Ranked is limited to modes that fit in one sitting (mirrors the server rule). */
  rankedAllowed: boolean;
}

export const GAME_MODES: GameMode[] = [
  { pieces: 24, name: 'Isınma', hint: '~2 dk', tier: 'easy', rankedAllowed: true },
  { pieces: 48, name: 'Hızlı', hint: '~5 dk', tier: 'easy', rankedAllowed: true },
  { pieces: 100, name: 'Standart', hint: '~12 dk', tier: 'normal', rankedAllowed: true },
  { pieces: 300, name: 'Zor', hint: '~35 dk', tier: 'hard', rankedAllowed: true },
  { pieces: 500, name: 'Uzman', hint: '~1 sa', tier: 'hard', rankedAllowed: false },
  { pieces: 1000, name: 'Maraton', hint: '2 sa+', tier: 'epic', rankedAllowed: false },
];

export interface GameType {
  id: 'jigsaw' | 'sudoku' | 'memory';
  name: string;
  icon: string;
  tagline: string;
  available: boolean;
}

export const GAME_TYPES: GameType[] = [
  { id: 'jigsaw', name: 'Puzzle Yarışı', icon: '🧩', tagline: 'Aynı resmi rakiplerinden önce tamamla.', available: true },
  { id: 'sudoku', name: 'Sudoku Düellosu', icon: '🔢', tagline: 'Aynı tahta, ilk doğru çözen kazanır.', available: false },
  { id: 'memory', name: 'Hafıza Kartları', icon: '🃏', tagline: 'Eşleri en hızlı bulan kazanır.', available: false },
];

/**
 * Holds choices that can't travel in the URL (an uploaded image).
 * Will later also hold the matchmaking/lobby state.
 */
@Injectable({ providedIn: 'root' })
export class GameSetupService {
  readonly customImage = signal<HTMLImageElement | null>(null);
  readonly customImageUrl = signal<string | null>(null);

  async loadCustomImage(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    const old = this.customImageUrl();
    if (old) URL.revokeObjectURL(old);
    this.customImage.set(img);
    this.customImageUrl.set(url);
  }
}

