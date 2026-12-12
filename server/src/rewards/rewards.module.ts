import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { addSeasonXp } from '../seasons/season-xp';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { ONLINE_ENABLED, UNRANKED_REQUIRED } from '../users/progression';
import { UsersService } from '../users/users.service';
import { Metric, Period, QuestDef } from './reward-rules';
import { LIVE } from '../live/live-config';
export type { Period } from './reward-rules';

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
  return addDays(key, -1);
}

function addDays(key: string, days: number): string {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from day key `from` to day key `to`. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Track day (1-based) a claim paid; claims made before the column existed derive it from the streak. */
function claimTrackDay(claim: { trackDay: number; streak: number }, length: number): number {
  return claim.trackDay > 0 ? claim.trackDay : ((claim.streak - 1) % length) + 1;
}

/**
 * Track day `gap` calendar days after a claim on track day `lastTrackDay`. Missed days are
 * skipped; once the 7 days of that track are over, a new track starts at day 1.
 */
export function nextTrackDay(lastTrackDay: number, gap: number, length: number): number {
  const day = lastTrackDay + gap;
  return day <= length ? day : 1;
}


/** Key, start and end of the current daily / weekly (Mon–Sun) / monthly window. */
export function periodWindow(period: Period, now = new Date()): { key: string; start: Date; end: Date } {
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

/** Quests that can actually be completed right now. */
function activePool(period: Period, rankedOk: boolean): QuestDef[] {
  return (LIVE.quests[period] ?? []).filter((q) => (ONLINE_ENABLED || !q.online) && (rankedOk || !RANKED_METRICS.has(q.metric)));
}
const RANKED_METRICS = new Set<Metric>(['ranked', 'rankedWins']);
/** Distinct ranked players in the last 7 days before ranked quests are handed out. */
const RANKED_QUEST_PLAYERS = 8;

type WindowMatch = {
  placement: number;
  /** Players in the match (bots too); wins and podiums need a rival. */
  players: number;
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
    // A win or podium needs a finished race against someone, and the podium can't be last place.
    case 'wins':
      return finished.filter((m) => m.placement === 1 && m.players > 1).length;
    case 'podiums':
      return finished.filter((m) => m.placement <= 3 && m.placement < m.players).length;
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
    const length = LIVE.economy.dailyRewards.length;
    const [todayClaim, yesterdayClaim, lastClaim] = await Promise.all([
      this.prisma.dailyClaim.findUnique({ where: { userId_day: { userId, day: today } } }),
      this.prisma.dailyClaim.findUnique({ where: { userId_day: { userId, day: previousDay(today) } } }),
      this.prisma.dailyClaim.findFirst({ where: { userId, day: { lt: today } }, orderBy: { day: 'desc' } }),
    ]);
    // Consecutive days (for the streak achievement): a missed day resets it.
    const streak = todayClaim ? todayClaim.streak : (yesterdayClaim?.streak ?? 0) + 1;
    // Day of the 7-day track: follows the calendar from the track's first day, so a missed
    // day is lost, not postponed (day 1 taken, day 2 missed → day 3 pays day 3).
    const trackDay = todayClaim
      ? claimTrackDay(todayClaim, length)
      : lastClaim
        ? nextTrackDay(claimTrackDay(lastClaim, length), daysBetween(lastClaim.day, today), length)
        : 1;
    const dayIndex = trackDay - 1;
    const trackStart = addDays(today, -dayIndex);
    const claims = await this.prisma.dailyClaim.findMany({
      where: { userId, day: { gte: trackStart, lte: today } },
      select: { day: true },
    });
    const last = dayIndex === length - 1;
    return {
      canClaim: !todayClaim,
      streak,
      dayIndex,
      trackDay,
      /** Track days (0-based) already collected; earlier days not listed were missed. */
      claimedDays: claims.map((c) => daysBetween(trackStart, c.day)),
      todayCoins: LIVE.economy.dailyRewards[dayIndex],
      /** Day 7 of the streak also gives gems. */
      todayGems: last ? LIVE.economy.dailyDay7Gems : 0,
      day7Gems: LIVE.economy.dailyDay7Gems,
      rewards: LIVE.economy.dailyRewards,
      nextResetAt: periodWindow('daily').end.getTime(),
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
        await tx.dailyClaim.create({ data: { userId, day, streak: state.streak, trackDay: state.trackDay, coins: state.todayCoins } });
        await applyCoins(tx, userId, state.todayCoins, 'daily', day, `Günlük ödül · ${state.trackDay}. gün`);
        if (state.todayGems > 0) await applyGems(tx, userId, state.todayGems, 'daily', day, `Günlük ödül · ${state.trackDay}. gün`);
      }),
    );
    return { coins: state.todayCoins, gems: state.todayGems, streak: state.streak, trackDay: state.trackDay, user: await this.users.publicProfile(userId) };
  }

  // ------------------------------------------------------------ quests (daily / weekly / monthly)

  async quests(userId: number, period: Period) {
    const w = periodWindow(period);
    const [rows, claims] = await Promise.all([
      this.prisma.matchPlayer.findMany({
        // Practice matches (no energy, no reward) don't count toward quests.
        where: { userId, practice: false, match: { createdAt: { gte: w.start, lt: w.end } } },
        select: {
          placement: true,
          finishTimeMs: true,
          previewUsed: true,
          ghostUsed: true,
          edgesUsed: true,
          match: { select: { ranked: true, gameType: true, pieceCount: true, playerCount: true } },
        },
      }),
      this.prisma.questClaim.findMany({ where: { userId, day: w.key, period }, select: { questId: true } }),
    ]);
    const matches: WindowMatch[] = rows.map((r) => ({
      placement: r.placement,
      players: r.match.playerCount,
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
      /** Weekly: gems for finishing all three. */
      bonusGems: period === 'weekly' ? LIVE.economy.weeklyQuestGems : 0,
      quests: pickQuests(activePool(period, (await this.rankedOk(period, w.key)) && (await this.rankedOpenFor(userId, w.start))), userId, w.key).map(({ metric, ...q }) => {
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
    // Never more than 3 quests a period, even if the pool changed meanwhile.
    const taken = await this.prisma.questClaim.count({ where: { userId, period, day: state.key } });
    if (taken >= 3) throw new BadRequestException('Bu dönemin görevlerini zaten tamamladın.');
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
    // All three weekly quests done: a few gems (a steady gem income for free players).
    let gems = 0;
    if (period === 'weekly' && taken + 1 >= 3 && LIVE.economy.weeklyQuestGems > 0) {
      gems = LIVE.economy.weeklyQuestGems;
      await this.prisma.$transaction((tx) => applyGems(tx, userId, gems, 'quest', `weekly:${state.key}`, 'Haftalık görevlerin hepsi'));
    }
    return { coins: quest.coins, xp: quest.xp, gems, user: await this.users.publicProfile(userId) };
  }

  /**
   * Ranked quests only when the ranked queue is alive (else they can't be done). Decided once
   * per period, so a player's three quests don't change in the middle of it.
   */
  private rankedCache = new Map<string, boolean>();
  private async rankedOk(period: Period, key: string): Promise<boolean> {
    const k = `${period}:${key}`;
    const hit = this.rankedCache.get(k);
    if (hit !== undefined) return hit;
    const since = new Date(Date.now() - 7 * 24 * 3600_000);
    const [n, players] = await Promise.all([
      this.prisma.match.count({ where: { ranked: true, createdAt: { gte: since } } }),
      // A handful of players matching each other again and again is not a live queue.
      this.prisma.matchPlayer.groupBy({ by: ['userId'], where: { userId: { not: null }, match: { ranked: true, createdAt: { gte: since } } } }),
    ]);
    const ok = n >= LIVE.economy.rankedQuestMin && players.length >= RANKED_QUEST_PLAYERS;
    if (this.rankedCache.size > 50) this.rankedCache.clear();
    this.rankedCache.set(k, ok);
    return ok;
  }

  /**
   * The player could play ranked when the period began (warm-up matches done in some game).
   * Measured at the period start, so the three quests don't change once it unlocks.
   */
  private async rankedOpenFor(userId: number, periodStart: Date): Promise<boolean> {
    const rows = await this.prisma.matchPlayer.groupBy({
      by: ['userId'],
      where: { userId, practice: false, match: { ranked: false, createdAt: { lt: periodStart } } },
      _count: { _all: true },
    });
    return (rows[0]?._count._all ?? 0) >= UNRANKED_REQUIRED;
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
      trackDay: daily.trackDay,
      streak: daily.streak,
      dailyGems: daily.todayGems,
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

  @Throttle(LIMIT.claim)
  @Post('daily/claim')
  claimDaily(@CurrentUser() user: AuthUser) {
    return this.rewards.claimDaily(user.id);
  }

  @Get('quests')
  quests(@CurrentUser() user: AuthUser, @Query('period') period?: string) {
    return this.rewards.quests(user.id, parsePeriod(period));
  }

  @Throttle(LIMIT.claim)
  @Post('quests/:id/claim')
  claimQuest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query('period') period?: string) {
    return this.rewards.claimQuest(user.id, parsePeriod(period), id);
  }
}

@Module({ controllers: [RewardsController], providers: [RewardsService] })
export class RewardsModule {}
