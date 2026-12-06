import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { DAY_MS, localDayKey, nextLocalMidnight } from '../common/time';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { UsersService } from '../users/users.service';
import { DailyChallengeGame, dailyChallengeFor, rankReward } from './daily-challenge.rules';

export { dailyChallengeFor, rankReward } from './daily-challenge.rules';

/** Coins for finishing today's game, given right away. */
export const FINISH_COINS = 30;
/** Sudoku: every wrong digit adds this much (same as the normal game). */
const SUDOKU_PENALTY_MS = 10_000;
/** The client's own clock may be this much lower than the server's (network delay). */
const CLOCK_TOLERANCE_MS = 2_000;
const MAX_RUN_MS = 6 * 3600_000;

const GAME_LABEL: Record<DailyChallengeGame, string> = { jigsaw: 'Puzzle', sudoku: 'Sudoku', memory: 'Hafıza Kartları' };

export class FinishChallengeDto {
  /** The client's own time (incl. sudoku penalties); the server checks it against its clock. */
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_RUN_MS)
  timeMs: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  mistakes: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  moves: number;
}

@Injectable()
export class DailyChallengeService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  /** Today's game, the leaderboard, my run and any rewards waiting from earlier days. */
  async state(userId: number, now = new Date()) {
    const challenge = dailyChallengeFor(localDayKey(now));
    const [mine, total, rows, pending] = await Promise.all([
      this.prisma.dailyChallengeRun.findUnique({ where: { userId_day: { userId, day: challenge.day } } }),
      this.finishedCount(challenge.day),
      this.prisma.dailyChallengeRun.findMany({
        where: { day: challenge.day, timeMs: { not: null } },
        orderBy: [{ timeMs: 'asc' }, { finishedAt: 'asc' }],
        take: 20,
        include: { user: { select: { username: true, avatar: true } } },
      }),
      this.pending(userId, challenge.day),
    ]);
    return {
      ...challenge,
      nextResetAt: nextLocalMidnight(now).getTime(),
      finishCoins: FINISH_COINS,
      rewards: REWARD_TABLE,
      total,
      me: mine ? await this.runView(mine) : null,
      rows: rows.map((r, i) => ({
        position: i + 1,
        userId: r.userId,
        username: r.user.username,
        avatar: r.user.avatar,
        timeMs: r.timeMs!,
        mistakes: r.mistakes,
      })),
      pending,
    };
  }

  /** The run starts now: one attempt per day, the clock is on the server. */
  async start(userId: number) {
    const now = new Date();
    const challenge = dailyChallengeFor(localDayKey(now));
    try {
      await this.prisma.dailyChallengeRun.create({ data: { userId, day: challenge.day, gameType: challenge.game, startedAt: now } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new BadRequestException('Bugünkü hakkını kullandın. Yarın yeni bir oyun gelecek!');
      throw e;
    }
    return { ...challenge, startedAt: now.getTime() };
  }

  async finish(userId: number, dto: FinishChallengeDto) {
    const now = new Date();
    // The open run is the latest unfinished one (a run started at 23:59 may end after midnight).
    const run = await this.prisma.dailyChallengeRun.findFirst({
      where: { userId, finishedAt: null, startedAt: { gte: new Date(now.getTime() - MAX_RUN_MS) } },
      orderBy: { startedAt: 'desc' },
    });
    if (!run) throw new BadRequestException('Açık bir Günün Oyunu denemen yok.');

    const elapsed = now.getTime() - run.startedAt.getTime();
    const penalty = run.gameType === 'sudoku' ? dto.mistakes * SUDOKU_PENALTY_MS : 0;
    // The client's time is used when it agrees with the server; it can never be much faster.
    const timeMs = Math.min(MAX_RUN_MS, Math.round(Math.max(dto.timeMs, elapsed + penalty - CLOCK_TOLERANCE_MS)));

    const done = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.dailyChallengeRun.updateMany({
        where: { userId, day: run.day, finishedAt: null },
        data: { finishedAt: now, timeMs, mistakes: dto.mistakes, moves: dto.moves, finishCoins: FINISH_COINS },
      });
      if (updated.count === 0) return false;
      await applyCoins(tx, userId, FINISH_COINS, 'daily_challenge', run.day, `Günün Oyunu · ${GAME_LABEL[run.gameType as DailyChallengeGame] ?? run.gameType} bitirildi`);
      return true;
    });
    if (!done) throw new BadRequestException('Bu deneme zaten kaydedildi.');

    const fresh = await this.prisma.dailyChallengeRun.findUniqueOrThrow({ where: { userId_day: { userId, day: run.day } } });
    return { run: await this.runView(fresh), coins: FINISH_COINS, user: await this.users.publicProfile(userId) };
  }

  /** Rank rewards of finished days (usually yesterday) that weren't collected yet. */
  async claim(userId: number) {
    const today = localDayKey();
    const runs = await this.prisma.dailyChallengeRun.findMany({
      where: { userId, day: { lt: today }, timeMs: { not: null }, claimedAt: null },
      orderBy: { day: 'asc' },
    });
    if (!runs.length) throw new BadRequestException('Alınacak bir Günün Oyunu ödülün yok.');
    const claimed: PendingReward[] = [];
    for (const run of runs) {
      const reward = await this.rewardOf(run);
      const ok = await this.prisma.$transaction(async (tx) => {
        const marked = await tx.dailyChallengeRun.updateMany({
          where: { userId, day: run.day, claimedAt: null },
          data: { claimedAt: new Date(), finalRank: reward.rank, rewardCoins: reward.coins, rewardGems: reward.gems },
        });
        if (marked.count === 0) return false;
        const note = `Günün Oyunu ${run.day} · ${reward.rank}. sıra`;
        if (reward.coins) await applyCoins(tx, userId, reward.coins, 'daily_challenge', run.day, note);
        if (reward.gems) await applyGems(tx, userId, reward.gems, 'daily_challenge', run.day, note);
        return true;
      });
      if (ok) claimed.push(reward);
    }
    return { claimed, user: await this.users.publicProfile(userId) };
  }

  // ------------------------------------------------------------ helpers

  private finishedCount(day: string) {
    return this.prisma.dailyChallengeRun.count({ where: { day, timeMs: { not: null } } });
  }

  private async rankOf(day: string, timeMs: number) {
    return (await this.prisma.dailyChallengeRun.count({ where: { day, timeMs: { lt: timeMs } } })) + 1;
  }

  private async runView(run: { day: string; gameType: string; startedAt: Date; finishedAt: Date | null; timeMs: number | null; mistakes: number; finishCoins: number }) {
    const finished = run.timeMs !== null;
    const [rank, total] = finished ? await Promise.all([this.rankOf(run.day, run.timeMs!), this.finishedCount(run.day)]) : [null, null];
    return {
      day: run.day,
      game: run.gameType,
      status: finished ? ('finished' as const) : ('abandoned' as const),
      startedAt: run.startedAt.getTime(),
      timeMs: run.timeMs,
      mistakes: run.mistakes,
      finishCoins: run.finishCoins,
      rank,
      total,
    };
  }

  private async rewardOf(run: { day: string; gameType: string; timeMs: number | null }): Promise<PendingReward> {
    const [rank, total] = await Promise.all([this.rankOf(run.day, run.timeMs!), this.finishedCount(run.day)]);
    return { day: run.day, game: run.gameType, timeMs: run.timeMs!, rank, total, ...rankReward(rank, total) };
  }

  private async pending(userId: number, today: string): Promise<PendingReward[]> {
    const runs = await this.prisma.dailyChallengeRun.findMany({
      where: { userId, day: { lt: today, gte: new Date(new Date(`${today}T00:00:00Z`).getTime() - 30 * DAY_MS).toISOString().slice(0, 10) }, timeMs: { not: null }, claimedAt: null },
      orderBy: { day: 'asc' },
    });
    return Promise.all(runs.map((r) => this.rewardOf(r)));
  }
}

interface PendingReward {
  day: string;
  game: string;
  timeMs: number;
  rank: number;
  total: number;
  coins: number;
  gems: number;
}

/** What the client shows in the reward list (same rules as rankReward). */
const REWARD_TABLE = [
  { label: '1.', coins: 500, gems: 10 },
  { label: '2.', coins: 300, gems: 5 },
  { label: '3.', coins: 200, gems: 3 },
  { label: '4. – 10.', coins: 100, gems: 0 },
  { label: 'İlk %50', coins: 50, gems: 0 },
];

@Controller('daily-challenge')
@UseGuards(AuthGuard)
export class DailyChallengeController {
  constructor(private challenge: DailyChallengeService) {}

  @Get()
  state(@CurrentUser() user: AuthUser) {
    return this.challenge.state(user.id);
  }

  @Post('start')
  start(@CurrentUser() user: AuthUser) {
    return this.challenge.start(user.id);
  }

  @Post('finish')
  finish(@CurrentUser() user: AuthUser, @Body() dto: FinishChallengeDto) {
    return this.challenge.finish(user.id, dto);
  }

  @Post('claim')
  claim(@CurrentUser() user: AuthUser) {
    return this.challenge.claim(user.id);
  }
}

@Module({ controllers: [DailyChallengeController], providers: [DailyChallengeService] })
export class DailyChallengeModule {}

