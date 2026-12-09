import { createSudoku, deckFaces } from '../daily-challenge/board-gen';
import type { GameId } from '../users/progression';
import { MIN_MS_PER_STEP, PRIVATE_MODES, QUEUES, QueueKind, ROYALE_ROUNDS, RUSH_SIZES, royaleRounds } from './arena.config';
import { JigsawTracker, ONLINE_ASPECT, chooseGrid } from './shared';

/**
 * Per-game rules of the online arena. The rooms only count "steps" (jigsaw merges,
 * sudoku cells, memory pairs); each game says what a step is, how big its boards are,
 * how fast a human can possibly go and how fast its bots play.
 *
 * Every move arrives as two integers:
 *  - jigsaw: [pieceA, pieceB] a link between two pieces
 *  - sudoku: [cell 0..80, digit 1..9]
 *  - memory: [cardA, cardB] the two cards turned up in one turn
 */
export interface StepTracker {
  readonly total: number;
  readonly steps: number;
  readonly done: boolean;
  /** Pieces / cells / cards on this board (rush and royale totals). */
  readonly pieceCount: number;
  /** Wrong digits / wrong pairs (sudoku, memory). */
  readonly mistakes: number;
  /** Applies a move; returns how many new steps it made (0 = nothing / wrong). */
  apply(a: number, b: number): number;
}

class JigsawSteps implements StepTracker {
  private t: JigsawTracker;
  readonly mistakes = 0;
  constructor(mode: number) {
    const { cols, rows } = chooseGrid(mode, ONLINE_ASPECT);
    this.t = new JigsawTracker(cols, rows);
  }
  get cols() { return this.t.cols; }
  get total() { return this.t.total; }
  get steps() { return this.t.steps; }
  get done() { return this.t.done; }
  get pieceCount() { return this.t.pieceCount; }
  apply(a: number, b: number): number {
    const before = this.t.steps;
    if (this.t.link(a, b) !== 'merged') return 0;
    return this.t.steps - before;
  }
}

/** Sudoku: a step is one correct digit in an empty cell. Wrong digits are counted, not stepped. */
export class SudokuSteps implements StepTracker {
  private puzzle: number[];
  private solution: number[];
  private filled = new Set<number>();
  readonly total: number;
  readonly pieceCount: number;
  mistakes = 0;
  constructor(seed: number, empty: number) {
    const s = createSudoku(seed, empty);
    this.puzzle = s.puzzle;
    this.solution = s.solution;
    this.total = s.puzzle.filter((v) => v === 0).length;
    this.pieceCount = this.total;
  }
  get steps() { return this.filled.size; }
  get done() { return this.filled.size >= this.total; }
  apply(cell: number, digit: number): number {
    if (!Number.isInteger(cell) || cell < 0 || cell > 80 || !Number.isInteger(digit) || digit < 1 || digit > 9) return 0;
    if (this.puzzle[cell] !== 0 || this.filled.has(cell)) return 0;
    if (this.solution[cell] !== digit) {
      this.mistakes++;
      return 0;
    }
    this.filled.add(cell);
    return 1;
  }
}

/** A card turned up: its face, and the turn it completed (if it was the second card). */
export interface MemoryFlip {
  face: number;
  pair: [number, number] | null;
  gained: number;
}

/**
 * Memory: a step is one found pair. A turn with two different cards is a mistake.
 * The player's client never has the deck: cards are turned up one at a time through
 * flip(), which reveals the face and, on the second card, decides the turn.
 */
export class MemorySteps implements StepTracker {
  /** Face of each position; equal faces make a pair. */
  private pairs: number[];
  private matched = new Set<number>();
  /** First card of the turn in progress. */
  private open: number | null = null;
  readonly total: number;
  readonly pieceCount: number;
  mistakes = 0;
  constructor(seed: number, cards: number) {
    this.pairs = deckFaces(seed, cards);
    this.pieceCount = this.pairs.length;
    this.total = this.pairs.length / 2;
  }
  faceOf(card: number): number {
    return this.pairs[card];
  }
  /** Would turning up `card` now complete a pair? (checked before the speed limit lets it through) */
  completesPair(card: number): boolean {
    return this.open !== null && this.open !== card && this.pairs[this.open] === this.pairs[card] && !this.matched.has(card);
  }
  /** Turns a card up; returns an error text when it can't be. */
  flip(card: number): MemoryFlip | string {
    const n = this.pairs.length;
    if (!Number.isInteger(card) || card < 0 || card >= n) return 'Geçersiz kart.';
    if (this.matched.has(card)) return 'Bu kart zaten eşleşti.';
    if (this.open === card) return 'Bu kart zaten açık.';
    if (this.open === null) {
      this.open = card;
      return { face: this.pairs[card], pair: null, gained: 0 };
    }
    const a = this.open;
    this.open = null;
    return { face: this.pairs[card], pair: [a, card], gained: this.apply(a, card) };
  }
  get steps() { return this.matched.size / 2; }
  get done() { return this.matched.size >= this.pairs.length; }
  apply(a: number, b: number): number {
    const n = this.pairs.length;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || a < 0 || b < 0 || a >= n || b >= n) return 0;
    if (this.matched.has(a) || this.matched.has(b)) return 0;
    if (this.pairs[a] !== this.pairs[b]) {
      this.mistakes++;
      return 0;
    }
    this.matched.add(a).add(b);
    return 1;
  }
}

export interface GameRules {
  /** Sizes a queue may use (null: the queue's own rule, e.g. royale). */
  queueModes(kind: QueueKind): number[] | null;
  privateModes: number[];
  /** Royale: the lobby picks the last round's size from these. */
  royaleFinals: number[];
  royaleDefault: number;
  royaleRounds(final: number): number[];
  rushSizes: number[];
  /** Default lobby size. */
  defaultMode: number;
  /** Jigsaw only: sabotage attacks and the rotating-pieces rule. */
  sabotage: boolean;
  rotate: boolean;
  /** Anti-cheat: on average a step can't come faster than this. */
  minMsPerStep: number;
  /** Mean seconds a normal bot needs per step on this board. */
  botSeconds(total: number, mode: number): number;
  tracker(seed: number, mode: number): StepTracker;
  /** The board must not reach the clients while it is played (memory: the deck). */
  secretBoard?: boolean;
  /** Pieces/cells/cards a board of this size has (for rush/royale totals). */
  pieceCount(mode: number): number;
}

const JIGSAW: GameRules = {
  queueModes: (kind) => QUEUES[kind].modes,
  privateModes: PRIVATE_MODES,
  royaleFinals: [48, 80, 150],
  royaleDefault: 80,
  royaleRounds,
  rushSizes: RUSH_SIZES,
  defaultMode: 48,
  sabotage: true,
  rotate: true,
  minMsPerStep: MIN_MS_PER_STEP,
  botSeconds: (total) => 3.2 + Math.log10(Math.max(10, total)) * 0.9,
  tracker: (_seed, mode) => new JigsawSteps(mode),
  pieceCount: (mode) => {
    const { cols, rows } = chooseGrid(mode, ONLINE_ASPECT);
    return cols * rows;
  },
};

/** Sudoku "size" = empty cells to fill (35 easy, 45 medium, 52 hard). */
const SUDOKU_ROYALE: Record<number, number[]> = {
  35: [16, 20, 24, 28, 32, 35],
  45: [20, 25, 30, 35, 40, 45],
  52: [24, 30, 36, 42, 47, 52],
};
const SUDOKU: GameRules = {
  queueModes: (kind) => (kind === 'royale' ? null : [35, 45, 52]),
  privateModes: [35, 45, 52],
  royaleFinals: [35, 45, 52],
  royaleDefault: 45,
  royaleRounds: (final) => SUDOKU_ROYALE[final] ?? SUDOKU_ROYALE[45],
  rushSizes: [10, 14, 18, 22, 26, 30, 34, 38, 42],
  defaultMode: 35,
  sabotage: false,
  rotate: false,
  minMsPerStep: 1_000,
  // ~6 s per cell on an easy board, slower when fewer givens help.
  // A normal bot about matches the level hints (Kolay ~4 dk, Orta ~8, Zor ~12).
  botSeconds: (_total, empty) => 4 + Math.max(0, empty - 20) * 0.2,
  tracker: (seed, mode) => new SudokuSteps(seed, mode),
  pieceCount: (mode) => mode,
};

/** Memory "size" = cards on the table (16, 24, 36, 64). */
const MEMORY_ROYALE: Record<number, number[]> = {
  24: [16, 16, 16, 24, 24, 24],
  36: [16, 16, 24, 24, 36, 36],
  64: [16, 24, 24, 36, 36, 64],
};
const MEMORY: GameRules = {
  queueModes: (kind) => (kind === 'royale' ? null : [16, 24, 36]),
  privateModes: [16, 24, 36, 64],
  royaleFinals: [24, 36, 64],
  royaleDefault: 36,
  royaleRounds: (final) => MEMORY_ROYALE[final] ?? MEMORY_ROYALE[36],
  rushSizes: [16, 16, 24, 24, 24, 36, 36, 36, 64],
  defaultMode: 16,
  sabotage: false,
  rotate: false,
  minMsPerStep: 450,
  // A pair needs a few looks; bigger tables mean more searching per pair.
  // A normal bot about matches the deck hints (16 kart ~1 dk … 64 kart ~8 dk).
  botSeconds: (_total, cards) => 3 + cards / 6,
  tracker: (seed, mode) => new MemorySteps(seed, mode),
  pieceCount: (mode) => mode,
  secretBoard: true,
};

export const GAME_RULES: Partial<Record<GameId, GameRules>> = { jigsaw: JIGSAW, sudoku: SUDOKU, memory: MEMORY };

export function rulesOf(game: string): GameRules {
  return GAME_RULES[game as GameId] ?? JIGSAW;
}

/** The size range the royale queue starts from (last round = the default final). */
export function royaleQueueFinal(game: string): number {
  return game === 'jigsaw' ? ROYALE_ROUNDS[ROYALE_ROUNDS.length - 1] : rulesOf(game).royaleDefault;
}
