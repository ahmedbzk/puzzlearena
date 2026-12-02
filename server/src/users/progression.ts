/**
 * Progression rules shared by every endpoint.
 *
 * - Level comes from XP (always grows, rewards playing).
 * - League tier comes from ranked rating (goes up and down).
 * - Ranked unlocks after UNRANKED_REQUIRED unranked matches.
 */

export const UNRANKED_REQUIRED = 3;
export const START_RATING = 1000;

/**
 * Game catalogue. Every game has its own league rating and its own
 * "3 unranked matches first" rule. `available` = playable today.
 */
/**
 * Ranked needs real opponents: it is played in the realtime arena (src/arena),
 * where the server decides results. Bot matches are always unranked.
 */
export const ONLINE_ENABLED = true;

export const GAMES = [
  { id: 'jigsaw', name: 'Puzzle Yarışı', available: true, modes: [24, 48, 100, 300, 500, 1000], rankedModes: [24, 48, 100, 300] },
  // Sudoku "mode" = cells to fill: Kolay 35, Orta 45, Zor 52 (bot matches; online comes later).
  { id: 'sudoku', name: 'Sudoku Düellosu', available: true, modes: [35, 45, 52], rankedModes: [35, 45, 52] },
  { id: 'memory', name: 'Hafıza Kartları', available: true, modes: [16, 24, 36, 64], rankedModes: [16, 24, 36] },
] as const;
export type GameId = (typeof GAMES)[number]['id'];
export const GAME_IDS = GAMES.map((g) => g.id) as GameId[];

export function gameById(id: string) {
  return GAMES.find((g) => g.id === id);
}

/** Kept for the jigsaw-only code paths. */
export const RANKED_MODES = [...GAMES[0].rankedModes];

export const TIERS = [
  { min: 0, name: 'Bronz' },
  { min: 1100, name: 'Gümüş' },
  { min: 1250, name: 'Altın' },
  { min: 1400, name: 'Platin' },
  { min: 1600, name: 'Elmas' },
];

export function tierFor(rating: number) {
  let index = 0;
  TIERS.forEach((t, i) => {
    if (rating >= t.min) index = i;
  });
  const next = TIERS[index + 1];
  return { tier: TIERS[index].name, tierMin: TIERS[index].min, nextTierMin: next?.min ?? null };
}

/** Level n needs 100 * n*(n-1)/2 total XP (100 for level 2, 300 for 3, 600 for 4 …). */
export function xpForLevel(level: number): number {
  return (100 * level * (level - 1)) / 2;
}

export function levelFromXp(xp: number): number {
  return Math.floor((1 + Math.sqrt(1 + (8 * xp) / 100)) / 2);
}

export function levelInfo(xp: number) {
  const level = levelFromXp(xp);
  return { xp, level, levelStartXp: xpForLevel(level), nextLevelXp: xpForLevel(level + 1) };
}

const PLACEMENT_FACTOR = [1, 0.7, 0.5, 0.35];

/** XP for one race: bigger puzzles and better placements earn more; ranked gives a bonus. */
export function xpForResult(pieceCount: number, placement: number, finished: boolean, ranked: boolean): number {
  const base = 10 * Math.sqrt(pieceCount);
  const factor = PLACEMENT_FACTOR[placement - 1] ?? 0.25;
  return Math.round(base * factor * (finished ? 1 : 0.5) * (ranked ? 1.25 : 1));
}

export function coinsForResult(pieceCount: number, placement: number, finished: boolean, ranked: boolean): number {
  const base = 3 * Math.sqrt(pieceCount);
  const factor = PLACEMENT_FACTOR[placement - 1] ?? 0.25;
  return Math.max(1, Math.round(base * factor * (finished ? 1 : 0.5) * (ranked ? 1.5 : 1)));
}

/**
 * Rating change: first place gains most, last place loses most.
 * 4 players → +30, +13, -3, -20. Bigger puzzles count a little more.
 */
export function ratingChangeFor(placement: number, playerCount: number, pieceCount: number): number {
  if (playerCount < 2) return 0;
  const spread = 30 - ((placement - 1) * 50) / (playerCount - 1);
  const weight = 1 + Math.min(0.5, Math.log10(pieceCount / 24) * 0.4);
  return Math.round(spread * Math.max(1, weight));
}
