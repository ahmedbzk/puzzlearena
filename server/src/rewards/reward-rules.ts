/**
 * Reward tables: the code defaults. The admin panel can change them at run time
 * (see live/live-config.ts: LIVE.economy.dailyRewards, LIVE.quests).
 */
export type Period = 'daily' | 'weekly' | 'monthly';

/** 7-day login track; after day 7 it starts again from day 1 (streak keeps counting). */
export const DAILY_REWARDS = [20, 30, 40, 50, 60, 80, 150];

export type Metric = 'finished' | 'wins' | 'podiums' | 'ranked' | 'pieces' | 'noHelp' | 'games' | 'rankedWins';

export interface QuestDef {
  id: string;
  title: string;
  icon: string;
  metric: Metric;
  target: number;
  coins: number;
  xp: number;
  /** Needs ranked (online) matches. */
  online?: boolean;
}

/** Three quests per period are picked for each player; bigger windows → bigger goals and rewards. */
export const QUEST_POOLS: Record<Period, QuestDef[]> = {
  daily: [
    { id: 'finish_3', title: '3 maç bitir', icon: '🏁', metric: 'finished', target: 3, coins: 40, xp: 30 },
    { id: 'win_1', title: 'Bir maçı 1. bitir', icon: '🥇', metric: 'wins', target: 1, coins: 50, xp: 40 },
    { id: 'podium_3', title: '3 kez ilk 3\'e gir', icon: '🏅', metric: 'podiums', target: 3, coins: 40, xp: 30 },
    { id: 'ranked_1', title: '1 dereceli maç oyna', icon: '🏆', metric: 'ranked', target: 1, coins: 50, xp: 40, online: true },
    { id: 'pieces_200', title: 'Toplam 200 parça / kart bitir', icon: '🧩', metric: 'pieces', target: 200, coins: 60, xp: 50 },
    { id: 'no_help_1', title: 'Yardım kullanmadan bir maç bitir', icon: '🧠', metric: 'noHelp', target: 1, coins: 60, xp: 50 },
    { id: 'two_games', title: '2 farklı oyunda maç bitir', icon: '🎮', metric: 'games', target: 2, coins: 60, xp: 50 },
  ],
  weekly: [
    { id: 'w_finish_20', title: '20 maç bitir', icon: '🏁', metric: 'finished', target: 20, coins: 250, xp: 200 },
    { id: 'w_win_7', title: '7 maç kazan', icon: '🥇', metric: 'wins', target: 7, coins: 300, xp: 250 },
    { id: 'w_podium_12', title: '12 kez ilk 3\'e gir', icon: '🏅', metric: 'podiums', target: 12, coins: 250, xp: 200 },
    { id: 'w_ranked_8', title: '8 dereceli maç oyna', icon: '🏆', metric: 'ranked', target: 8, coins: 300, xp: 250, online: true },
    { id: 'w_pieces_1500', title: 'Toplam 1500 parça / kart bitir', icon: '🧩', metric: 'pieces', target: 1500, coins: 350, xp: 300 },
    { id: 'w_no_help_5', title: 'Yardım kullanmadan 5 maç bitir', icon: '🧠', metric: 'noHelp', target: 5, coins: 300, xp: 250 },
  ],
  monthly: [
    { id: 'm_finish_80', title: '80 maç bitir', icon: '🏁', metric: 'finished', target: 80, coins: 1000, xp: 800 },
    { id: 'm_win_30', title: '30 maç kazan', icon: '🥇', metric: 'wins', target: 30, coins: 1200, xp: 1000 },
    { id: 'm_ranked_wins_10', title: '10 dereceli maç kazan', icon: '👑', metric: 'rankedWins', target: 10, coins: 1200, xp: 1000, online: true },
    { id: 'm_pieces_6000', title: 'Toplam 6000 parça / kart bitir', icon: '🧩', metric: 'pieces', target: 6000, coins: 1500, xp: 1200 },
    { id: 'm_podium_40', title: '40 kez ilk 3\'e gir', icon: '🏅', metric: 'podiums', target: 40, coins: 1000, xp: 800 },
    { id: 'm_no_help_20', title: 'Yardım kullanmadan 20 maç bitir', icon: '🧠', metric: 'noHelp', target: 20, coins: 1000, xp: 800 },
  ],
};
