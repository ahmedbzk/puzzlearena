import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';

/** Days are counted in Turkey time (UTC+3) so the reset happens at local midnight. */
const TZ_OFFSET_MS = 3 * 3600_000;

export function dayKey(date = new Date()): string {
  return new Date(date.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant when the given Turkey-time day starts. */
function dayStart(key: string): Date {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() - TZ_OFFSET_MS);
}

function previousDay(key: string): string {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
}

/** 7-day login track; after day 7 it starts again from day 1 (streak keeps counting). */
export const DAILY_REWARDS = [20, 30, 40, 50, 60, 80, 150];

interface QuestDef {
  id: string;
  title: string;
  icon: string;
  target: number;
  coins: number;
  xp: number;
}

/** Pool of daily quests; three are picked per player per day. */
export const QUESTS: QuestDef[] = [
  { id: 'finish_3', title: '3 maç bitir', icon: '🏁', target: 3, coins: 40, xp: 30 },
  { id: 'win_1', title: 'Bir maçı 1. bitir', icon: '🥇', target: 1, coins: 50, xp: 40 },
  { id: 'podium_3', title: '3 kez ilk 3\'e gir', icon: '🏅', target: 3, coins: 40, xp: 30 },
  { id: 'ranked_1', title: '1 dereceli maç oyna', icon: '🏆', target: 1, coins: 50, xp: 40 },
  { id: 'pieces_200', title: 'Toplam 200 parça / kart bitir', icon: '🧩', target: 200, coins: 60, xp: 50 },
  { id: 'no_help_1', title: 'Yardım kullanmadan bir maç bitir', icon: '🧠', target: 1, coins: 60, xp: 50 },
  { id: 'two_games', title: '2 farklı oyunda maç bitir', icon: '🎮', target: 2, coins: 60, xp: 50 },
];

type DayMatch = {
  placement: number;
  finished: boolean;
  ranked: boolean;
  gameType: string;
  pieceCount: number;
  noHelp: boolean;
};

function progressOf(quest: QuestDef, matches: DayMatch[]): number {
  const finished = matches.filter((m) => m.finished);
  switch (quest.id) {
    case 'finish_3':
      return finished.length;
    case 'win_1':
      return matches.filter((m) => m.placement === 1).length;
    case 'podium_3':
      return matches.filter((m) => m.placement <= 3).length;
    case 'ranked_1':
      return matches.filter((m) => m.ranked).length;
    case 'pieces_200':
      return finished.reduce((sum, m) => sum + m.pieceCount, 0);
    case 'no_help_1':
      return finished.filter((m) => m.noHelp).length;
    case 'two_games':
      return new Set(finished.map((m) => m.gameType)).size;
    default:
      return 0;
  }
}

/** Deterministic pick of 3 distinct quests for (user, day). */
function questsFor(userId: number, day: string): QuestDef[] {
  let h = userId * 2654435761;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const pool = [...QUESTS];
  const picked: QuestDef[] = [];
  while (picked.length < 3) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    const i = (h >>> 0) % pool.length;
    picked.push(pool.splice(i, 1)[0]);
  }
  return picked;
}

@Injectable()
export class RewardsService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  // ------------------------------------------------------------ daily login reward

  async daily(userId: number) {
    const today = dayKey();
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
      nextResetAt: dayStart(today).getTime() + 86_400_000,
    };
  }

  async claimDaily(userId: number) {
    const state = await this.daily(userId);
    if (!state.canClaim) throw new BadRequestException('Bugünün ödülünü zaten aldın. Yarın tekrar gel!');
    await this.prisma.$transaction([
      this.prisma.dailyClaim.create({
        data: { userId, day: dayKey(), streak: state.streak, coins: state.todayCoins },
      }),
      this.prisma.user.update({ where: { id: userId }, data: { coins: { increment: state.todayCoins } } }),
    ]);
    return { coins: state.todayCoins, streak: state.streak, user: await this.users.publicProfile(userId) };
  }

  // ------------------------------------------------------------ daily quests

  async quests(userId: number) {
    const day = dayKey();
    const [rows, claims] = await Promise.all([
      this.prisma.matchPlayer.findMany({
        where: { userId, match: { createdAt: { gte: dayStart(day) } } },
        select: {
          placement: true,
          finishTimeMs: true,
          previewUsed: true,
          ghostUsed: true,
          edgesUsed: true,
          match: { select: { ranked: true, gameType: true, pieceCount: true } },
        },
      }),
      this.prisma.questClaim.findMany({ where: { userId, day }, select: { questId: true } }),
    ]);
    const matches: DayMatch[] = rows.map((r) => ({
      placement: r.placement,
      finished: r.finishTimeMs !== null,
      ranked: r.match.ranked,
      gameType: r.match.gameType,
      pieceCount: r.match.pieceCount,
      noHelp: !r.previewUsed && !r.ghostUsed && !r.edgesUsed,
    }));
    const claimed = new Set(claims.map((c) => c.questId));
    return questsFor(userId, day).map((q) => {
      const progress = Math.min(q.target, progressOf(q, matches));
      return { ...q, progress, completed: progress >= q.target, claimed: claimed.has(q.id) };
    });
  }

  async claimQuest(userId: number, questId: string) {
    const quest = (await this.quests(userId)).find((q) => q.id === questId);
    if (!quest) throw new NotFoundException('Bu görev bugün senin listende yok.');
    if (quest.claimed) throw new BadRequestException('Bu görevin ödülünü zaten aldın.');
    if (!quest.completed) throw new BadRequestException('Görev henüz tamamlanmadı.');
    await this.prisma.$transaction([
      this.prisma.questClaim.create({
        data: { userId, day: dayKey(), questId, coins: quest.coins, xp: quest.xp },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { coins: { increment: quest.coins }, xp: { increment: quest.xp } },
      }),
    ]);
    return { coins: quest.coins, xp: quest.xp, user: await this.users.publicProfile(userId) };
  }

  /** For lobby badges: is there something to collect? */
  async summary(userId: number) {
    const [daily, quests] = await Promise.all([this.daily(userId), this.quests(userId)]);
    return {
      dailyAvailable: daily.canClaim,
      questsReady: quests.filter((q) => q.completed && !q.claimed).length,
      questsDone: quests.filter((q) => q.claimed).length,
      questsTotal: quests.length,
    };
  }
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
  quests(@CurrentUser() user: AuthUser) {
    return this.rewards.quests(user.id);
  }

  @Post('quests/:id/claim')
  claimQuest(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rewards.claimQuest(user.id, id);
  }
}

@Module({ controllers: [RewardsController], providers: [RewardsService] })
export class RewardsModule {}
