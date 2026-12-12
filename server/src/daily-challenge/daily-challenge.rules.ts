import { DAILY_PICTURES as PICTURES } from '../arena/arena.config';
import { subSeed } from '../arena/shared';
import { DAY_MS, toInstant } from '../common/time';

export type DailyChallengeGame = 'jigsaw' | 'sudoku' | 'memory';

const GAMES: DailyChallengeGame[] = ['jigsaw', 'sudoku', 'memory'];

/**
 * Size of each game's daily board (~3–5 minutes for most players):
 * jigsaw = pieces, sudoku = empty cells (35 = Kolay), memory = cards (36 = Zor).
 */
const SIZES: Record<DailyChallengeGame, number> = { jigsaw: 48, sudoku: 35, memory: 36 };

/** Days before this one keep the old pick (a hash of the date), so past results stay as they were. */
const ROTATION_FROM = '2026-12-12';
/** Shifts the rotation so its first day (12 Dec) is not memory, the game of 11 Dec. */
const ROTATION_SHIFT = 2;

function hashText(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Order of the 3 games in 3-day block `block` (a shuffle picked from the block number). */
function blockOrder(block: number): DailyChallengeGame[] {
  const order = [...GAMES];
  let h = hashText(`gunun-oyunu-blok:${block}`);
  for (let i = order.length - 1; i > 0; i--) {
    h = subSeed(h, i);
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * Game of the day from the rotation: every 3 days each game comes once, in a shuffled
 * order, and the same game never comes two days running (also across blocks).
 */
export function rotationGame(day: string): DailyChallengeGame {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS) + ROTATION_SHIFT;
  const block = Math.floor(n / GAMES.length);
  const order = blockOrder(block);
  const prev = blockOrder(block - 1);
  // The block would start with the game that ended the previous one: swap its first two.
  if (order[0] === prev[GAMES.length - 1]) [order[0], order[1]] = [order[1], order[0]];
  return order[n - block * GAMES.length];
}

/** The game of a given day: the same for everyone. */
export function dailyChallengeFor(day: string) {
  const h = hashText(`gunun-oyunu:${day}`);
  const game = day >= ROTATION_FROM ? rotationGame(day) : GAMES[subSeed(h, 3) % GAMES.length];
  const seed = subSeed(h, 11) % 2 ** 31 || 1;
  return {
    day,
    game,
    seed,
    size: SIZES[game],
    picture: game === 'jigsaw' ? PICTURES[subSeed(h, 5) % PICTURES.length] : null,
  };
}

/**
 * Rank prizes are paid in full only when at least this many players finished the day.
 * With fewer they shrink in proportion: alone (or with a second account) the 1st place
 * is worth 1/10 of the full prize, not 500 gold and 10 gems.
 */
export const FULL_FIELD = 10;

/** Reward for the final rank of a finished day (rank is 1-based among finishers). */
export function rankReward(rank: number, total: number): { coins: number; gems: number } {
  const full = fullRankReward(rank, total);
  if (total >= FULL_FIELD) return full;
  const share = Math.max(0, total) / FULL_FIELD;
  return { coins: Math.round(full.coins * share), gems: Math.floor(full.gems * share) };
}

function fullRankReward(rank: number, total: number): { coins: number; gems: number } {
  if (rank === 1) return { coins: 500, gems: 10 };
  if (rank === 2) return { coins: 300, gems: 5 };
  if (rank === 3) return { coins: 200, gems: 3 };
  if (rank <= 10) return { coins: 100, gems: 0 };
  if (rank <= Math.ceil(total / 2)) return { coins: 50, gems: 0 };
  return { coins: 0, gems: 0 };
}

// ------------------------------------------------------------ timing

/** A run may last at most this long. */
export const MAX_RUN_MS = 6 * 3600_000;
/** A run started late in the day may still finish this long after midnight; the day's ranks are final after that. */
export const LATE_FINISH_MS = 30 * 60_000;

/**
 * Fastest believable time for the day's board, well below a quick human:
 * jigsaw ~1.5 s a piece, sudoku ~2 s an empty cell, memory ~0.6 s a card plus the
 * 0.75 s the board stays locked after every wrong pair.
 */
export function minTimeMs(game: DailyChallengeGame, size: number, mistakes = 0): number {
  if (game === 'jigsaw') return size * 1500;
  if (game === 'sudoku') return size * 2000;
  return size * 600 + mistakes * 750;
}

/** When results of `day` are final and its rank rewards can be collected. */
export function claimableAt(day: string): number {
  return toInstant(new Date(new Date(`${day}T00:00:00Z`).getTime() + DAY_MS)).getTime() + LATE_FINISH_MS;
}

/** Last moment a run of `day` started at `startedAt` can still be finished. */
export function finishDeadline(day: string, startedAt: number): number {
  return Math.min(startedAt + MAX_RUN_MS, claimableAt(day));
}

/**
 * Jigsaw proof: a solve needs about one join per piece, spread over the run in time order.
 * A script finishing the board at once has no such log, or one with joins bunched together.
 */
export function plausibleJoins(joins: number[] | undefined, size: number, elapsedMs: number): boolean {
  if (!Array.isArray(joins) || joins.length < Math.floor(size * 0.8)) return false;
  let quick = 0;
  for (let i = 0; i < joins.length; i++) {
    if (i > 0 && joins[i] < joins[i - 1]) return false;
    if (i > 0 && joins[i] - joins[i - 1] < 120) quick++;
  }
  // The log must fit inside the run the server saw (a little slack for the clocks).
  if (joins[joins.length - 1] > elapsedMs + 10_000) return false;
  // A dropped piece may join two clusters at once, but most joins are separate moves.
  return quick <= joins.length * 0.3;
}
