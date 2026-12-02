import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { addSeasonXp } from '../seasons/season-xp';
import { applyCoins } from '../users/coin-ledger';
import { ONLINE_ENABLED } from '../users/progression';
import { UsersService } from '../users/users.service';

/** Runs a claim; a parallel duplicate caught by the unique index gets a clear 400 instead of a 500. */
async function onceOnly<T>(message: string, claim: () => Promise<T>): Promise<T> {
  try {
    return await claim();
  } catch (e) {
    if (isUniqueViolation(e)) throw new BadRequestException(message);
    throw e;
  }
}

// ------------------------------------------------------------ time windows (Turkey time, UTC+3)

const TZ_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;

/** Local (Turkey) calendar date as a UTC-midnight Date, for easy arithmetic. */
function localDate(now = new Date()): Date {
  const d = new Date(now.getTime() + TZ_OFFSET_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Turn a local midnight back into the real UTC instant. */
function toInstant(localMidnight: Date): Date {
  return new Date(localMidnight.getTime() - TZ_OFFSET_MS);
}

export function dayKey(date = new Date()): string {
  return localDate(date).toISOString().slice(0, 10);
}

function previousDay(key: string): string {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() - DAY_MS).toISOString().slice(0, 10);
}

export type Period = 'daily' | 'weekly' | 'monthly';

/** Key, start and end of the current daily / weekly (Mon–Sun) / monthly window. */
function window(period: Period, now = new Date()): { key: string; start: Date; end: Date } {
  const today = localDate(now);
  if (period === 'daily') {
    return { key: dayKey(now), start: toInstant(today), end: toInstant(new Date(today.getTime() + DAY_MS)) };
  }
  if (period === 'weekly') {
    const weekday = (today.getUTCDay() + 6) % 7; // Monday = 0
    const monday = new Date(today.getTime() - weekday * DAY_MS);
    // ISO week number (week containing the Thursday).
    const thursday = new Date(monday.getTime() + 3 * DAY_MS);
    const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((thursday.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
    return {
      key: `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`,
      start: toInstant(monday),
      end: toInstant(new Date(monday.getTime() + 7 * DAY_MS)),
    };
  }
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  return { key: first.toISOString().slice(0, 7), start: toInstant(first), end: toInstant(next) };
}

// ------------------------------------------------------------ catalogue

/** 7-day login track; after day 7 it starts again from day 1 (streak keeps counting). */
export const DAILY_REWARDS = [20, 30, 40, 50, 60, 80, 150];

type Metric = 'finished' | 'wins' | 'podiums' | 'ranked' | 'pieces' | 'noHelp' | 'games' | 'rankedWins';

interface QuestDef {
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

/** Quests that can actually be completed right now. */
function activePool(period: Period): QuestDef[] {
  return QUEST_POOLS[period].filter((q) => ONLINE_ENABLED || !q.online);
}

type WindowMatch = {
  placement: number;
  finished: boolean;
  ranked: boolean;
  gameType: string;
  pieceCount: number;
  noHelp: boolean;
};

function measure(metric: Metric, matches: WindowMatch[]): number {
  const finished = matches.filter((m) => m.finished);
  switch (metric) {
    case 'finished':
      return finished.length;
    case 'wins':
      return matches.filter((m) => m.placement === 1).length;
    case 'podiums':
      return matches.filter((m) => m.placement <= 3).length;
    case 'ranked':
      return matches.filter((m) => m.ranked).length;
    case 'rankedWins':
      return matches.filter((m) => m.ranked && m.placement === 1).length;
    case 'pieces':
      return finished.reduce((sum, m) => sum + m.pieceCount, 0);
    case 'noHelp':
      return finished.filter((m) => m.noHelp).length;
    case 'games':
      return new Set(finished.map((m) => m.gameType)).size;
  }
}

/** Deterministic pick of 3 distinct quests for (user, period key). */
function pickQuests(pool: QuestDef[], userId: number, key: string): QuestDef[] {
  let h = userId * 2654435761;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rest = [...pool];
  const picked: QuestDef[] = [];
  while (picked.length < Math.min(3, pool.length)) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    picked.push(rest.splice((h >>> 0) % rest.length, 1)[0]);
  }
  return picked;
}

const PERIOD_LABEL: Record<Period, string> = { daily: 'Günlük', weekly: 'Haftalık', monthly: 'Aylık' };

@Injectable()
export class RewardsService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  // ------------------------------------------------------------ daily login reward

  async daily(userId: number, now = new Date()) {
    const today = dayKey(now);
    const [todayClaim, yesterdayClaim] = await Promise.all([
      this.prisma.dailyClaim.findUnique({ where: { userId_day: { userId, day: today } } }),
      this.prisma.dailyClaim.findUnique({ where: { userId_day: { userId, day: previousDay(today) } } }),
    ]);
    // Streak the player is on (or would be on after claiming today).
    const streak = todayClaim ? todayClaim.streak : (yesterdayClaim?.streak ?? 0) + 1;
    const dayIndex = (streak - 1) % DAILY_REWARDS.length;
    return {
      canClaim: !todayClaim,
      streak,
      dayIndex,
      todayCoins: DAILY_REWARDS[dayIndex],
      rewards: DAILY_REWARDS,
      nextResetAt: window('daily').end.getTime(),
    };
  }

  async claimDaily(userId: number) {
    // One instant for the whole claim, so a claim at midnight can't mix two days.
    const now = new Date();
    const day = dayKey(now);
    const state = await this.daily(userId, now);
    const already = 'Bugünün ödülünü zaten aldın. Yarın tekrar gel!';
    if (!state.canClaim) throw new BadRequestException(already);
    await onceOnly(already, () =>
      this.prisma.$transaction(async (tx) => {
        await tx.dailyClaim.create({ data: { userId, day, streak: state.streak, coins: state.todayCoins } });
        await applyCoins(tx, userId, state.todayCoins, 'daily', day, `Günlük ödül · ${state.streak}. gün`);
      }),
    );
    return { coins: state.todayCoins, streak: state.streak, user: await this.users.publicProfile(userId) };
  }

  // ------------------------------------------------------------ quests (daily / weekly / monthly)

  async quests(userId: number, period: Period) {
    const w = window(period);
    const [rows, claims] = await Promise.all([
      this.prisma.matchPlayer.findMany({
        where: { userId, match: { createdAt: { gte: w.start, lt: w.end } } },
        select: {
          placement: true,
          finishTimeMs: true,
          previewUsed: true,
          ghostUsed: true,
          edgesUsed: true,
          match: { select: { ranked: true, gameType: true, pieceCount: true } },
        },
      }),
      this.prisma.questClaim.findMany({ where: { userId, day: w.key, period }, select: { questId: true } }),
    ]);
    const matches: WindowMatch[] = rows.map((r) => ({
      placement: r.placement,
      finished: r.finishTimeMs !== null,
      ranked: r.match.ranked,
      gameType: r.match.gameType,
      pieceCount: r.match.pieceCount,
      noHelp: !r.previewUsed && !r.ghostUsed && !r.edgesUsed,
    }));
    const claimed = new Set(claims.map((c) => c.questId));
    return {
      period,
      key: w.key,
      endsAt: w.end.getTime(),
      quests: pickQuests(activePool(period), userId, w.key).map(({ metric, ...q }) => {
        const progress = Math.min(q.target, measure(metric, matches));
        return { ...q, progress, completed: progress >= q.target, claimed: claimed.has(q.id) };
      }),
    };
  }

  async claimQuest(userId: number, period: Period, questId: string) {
    const state = await this.quests(userId, period);
    const quest = state.quests.find((q) => q.id === questId);
    if (!quest) throw new NotFoundException('Bu görev şu an senin listende yok.');
    if (quest.claimed) throw new BadRequestException('Bu görevin ödülünü zaten aldın.');
    if (!quest.completed) throw new BadRequestException('Görev henüz tamamlanmadı.');
    await onceOnly('Bu görevin ödülünü zaten aldın.', () =>
      this.prisma.$transaction(async (tx) => {
        await tx.questClaim.create({
          data: { userId, period, day: state.key, questId, coins: quest.coins, xp: quest.xp },
        });
        await tx.user.update({ where: { id: userId }, data: { xp: { increment: quest.xp } } });
        await addSeasonXp(tx, userId, quest.xp);
        await applyCoins(tx, userId, quest.coins, 'quest', questId, `${PERIOD_LABEL[period]} görev: ${quest.title}`);
      }),
    );
    return { coins: quest.coins, xp: quest.xp, user: await this.users.publicProfile(userId) };
  }

  /** For lobby badges: is there something to collect? */
  async summary(userId: number) {
    const [daily, d, wk, m] = await Promise.all([
      this.daily(userId),
      this.quests(userId, 'daily'),
      this.quests(userId, 'weekly'),
      this.quests(userId, 'monthly'),
    ]);
    const ready = (s: { quests: { completed: boolean; claimed: boolean }[] }) =>
      s.quests.filter((q) => q.completed && !q.claimed).length;
    return {
      dailyAvailable: daily.canClaim,
      questsReady: ready(d) + ready(wk) + ready(m),
      readyByPeriod: { daily: ready(d), weekly: ready(wk), monthly: ready(m) },
      questsDone: d.quests.filter((q) => q.claimed).length,
      questsTotal: d.quests.length,
    };
  }
}

function parsePeriod(value: string | undefined): Period {
  if (value === 'weekly' || value === 'monthly') return value;
  return 'daily';
}

@Controller('rewards')
@UseGuards(AuthGuard)
export class RewardsController {
  constructor(private rewards: RewardsService) {}

  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.rewards.summary(user.id);
  }

  @Get('daily')
  daily(@CurrentUser() user: AuthUser) {
    return this.rewards.daily(user.id);
  }

  @Post('daily/claim')
  claimDaily(@CurrentUser() user: AuthUser) {
    return this.rewards.claimDaily(user.id);
  }

  @Get('quests')
  quests(@CurrentUser() user: AuthUser, @Query('period') period?: string) {
    return this.rewards.quests(user.id, parsePeriod(period));
  }

  @Post('quests/:id/claim')
  claimQuest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('period') period?: string) {
    return this.rewards.claimQuest(user.id, parsePeriod(period), id);
  }
}

@Module({ controllers: [RewardsController], providers: [RewardsService] })
export class RewardsModule {}
