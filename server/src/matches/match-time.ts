/** Sudoku adds this much to the clock for every wrong digit (client: PENALTY_MS). */
export const SUDOKU_PENALTY_MS = 10_000;

/**
 * The real time a reported race took: the reported time minus the penalty seconds the game
 * added for mistakes. Wall-clock checks (ticket age, overlap with the previous match) use
 * this, since penalties make the clock run ahead of real time.
 * Claiming more mistakes only makes the reported time worse, so it is not worth faking.
 */
export function wallClockMs(gameType: string, timeMs: number, mistakes = 0): number {
  if (gameType !== 'sudoku') return timeMs;
  const n = Math.max(0, Math.floor(mistakes));
  return Math.max(0, timeMs - n * SUDOKU_PENALTY_MS);
}
