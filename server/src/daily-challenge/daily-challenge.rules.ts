import { PICTURES } from '../arena/arena.config';
import { subSeed } from '../arena/shared';

export type DailyChallengeGame = 'jigsaw' | 'sudoku' | 'memory';

const GAMES: DailyChallengeGame[] = ['jigsaw', 'sudoku', 'memory'];

/**
 * Size of each game's daily board (~3–5 minutes for most players):
 * jigsaw = pieces, sudoku = empty cells (35 = Kolay), memory = cards (36 = Zor).
 */
const SIZES: Record<DailyChallengeGame, number> = { jigsaw: 48, sudoku: 35, memory: 36 };

/** The game of a given day: picked "randomly" from the date, the same for everyone. */
export function dailyChallengeFor(day: string) {
  let h = 2166136261;
  for (const ch of `gunun-oyunu:${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h >>>= 0;
  const game = GAMES[subSeed(h, 3) % GAMES.length];
  const seed = subSeed(h, 11) % 2 ** 31 || 1;
  return {
    day,
    game,
    seed,
    size: SIZES[game],
    picture: game === 'jigsaw' ? PICTURES[subSeed(h, 5) % PICTURES.length] : null,
  };
}

/** Reward for the final rank of a finished day (rank is 1-based among finishers). */
export function rankReward(rank: number, total: number): { coins: number; gems: number } {
  if (rank === 1) return { coins: 500, gems: 10 };
  if (rank === 2) return { coins: 300, gems: 5 };
  if (rank === 3) return { coins: 200, gems: 3 };
  if (rank <= 10) return { coins: 100, gems: 0 };
  if (rank <= Math.ceil(total / 2)) return { coins: 50, gems: 0 };
  return { coins: 0, gems: 0 };
}
