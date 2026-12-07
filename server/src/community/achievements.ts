/**
 * Achievements (Başarımlar). Progress is counted from records the game already keeps
 * (matches, daily rewards, friends …), so nothing extra is tracked per match. Each
 * achievement has tiers; every reached tier can be claimed once for its reward.
 */

export type AchMetric =
  | 'matches'
  | 'wins'
  | 'winsJigsaw'
  | 'winsSudoku'
  | 'winsMemory'
  | 'onlineWins'
  | 'royaleWins'
  | 'level'
  | 'streak'
  | 'friends'
  | 'items'
  | 'dailyChallenge'
  | 'quests'
  | 'invites';

export interface AchievementDef {
  id: string;
  metric: AchMetric;
  /** Target per tier, rising. */
  tiers: number[];
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'veteran', metric: 'matches', tiers: [10, 50, 200, 1000, 5000] },
  { id: 'winner', metric: 'wins', tiers: [5, 25, 100, 500, 2000] },
  { id: 'jigsaw', metric: 'winsJigsaw', tiers: [3, 20, 100, 400] },
  { id: 'sudoku', metric: 'winsSudoku', tiers: [3, 20, 100, 400] },
  { id: 'memory', metric: 'winsMemory', tiers: [3, 20, 100, 400] },
  { id: 'online', metric: 'onlineWins', tiers: [1, 10, 50, 200] },
  { id: 'royale', metric: 'royaleWins', tiers: [1, 5, 25, 100] },
  { id: 'level', metric: 'level', tiers: [5, 10, 20, 35, 50] },
  { id: 'streak', metric: 'streak', tiers: [3, 7, 14, 30] },
  { id: 'social', metric: 'friends', tiers: [1, 5, 15, 40] },
  { id: 'collector', metric: 'items', tiers: [3, 10, 25, 50] },
  { id: 'daily', metric: 'dailyChallenge', tiers: [1, 7, 30, 100] },
  { id: 'quests', metric: 'quests', tiers: [5, 25, 100, 300] },
  { id: 'inviter', metric: 'invites', tiers: [1, 3, 10] },
];

/** Reward for tier n (0-based): grows with the tier; the top tiers add gems. */
const TIER_COINS = [50, 150, 400, 1000, 2500];
const TIER_GEMS = [0, 0, 5, 15, 40];

export function tierReward(tierIndex: number): { coins: number; gems: number } {
  const i = Math.min(tierIndex, TIER_COINS.length - 1);
  return { coins: TIER_COINS[i], gems: TIER_GEMS[i] };
}

/** How many tiers a value has reached (0 = none). */
export function reachedTiers(def: AchievementDef, value: number): number {
  return def.tiers.filter((t) => value >= t).length;
}

export function achievementById(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}
