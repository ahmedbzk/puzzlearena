import { closedReason } from '../live/live-config';
import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, UseGuards, ForbiddenException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { DAY_MS, localDayKey, nextLocalMidnight } from '../common/time';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { flagCheat } from '../common/cheat-flag';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { UsersService } from '../users/users.service';
import { lockUser } from '../users/lock';
import { addFlip, boardCleared, flipState, parseFlips } from '../matches/memory-flips';
import { createSudoku, isSolvedSudoku, memoryFaces } from './board-gen';
import { DailyChallengeGame, FULL_FIELD, MAX_RUN_MS, claimableAt, dailyChallengeFor, finishDeadline, minTimeMs, plausibleJoins, rankReward } from './daily-challenge.rules';

export { dailyChallengeFor, rankReward } from './daily-challenge.rules';

/** Coins for finishing today's game, given right away. */
export const FINISH_COINS = 30;
/** Sudoku: every wrong digit adds this much (same as the normal game). */
const SUDOKU_PENALTY_MS = 10_000;
/** The client's own clock may be this much lower than the server's (network delay). */
const CLOCK_TOLERANCE_MS = 2_000;
/**
 * The server clock starts when the board is revealed (start); the client's clock only after
 * the play screen loaded and counted down (5 s). The client's time is trusted within this gap.
 */
const START_ALLOWANCE_MS = 8_000;
/** The play screen calls start again when its countdown ends: the open run is reused, not restarted. */
const START_REUSE_MS = 10 * 60_000;


export class FlipChallengeDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(63)
  card: number;
}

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

  /** Sudoku: the solved grid (81 digits, row by row). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(81)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(9, { each: true })
  grid?: number[];

  /** Memory: every turn in order, as the two card positions turned up. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  flips?: number[][];

  /** Jigsaw: when each join happened, in ms after the start (one per merge). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @IsInt({ each: true })
  @Min(0, { each: true })
  joins?: number[];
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
    const [mine, total, rows, unclaimed] = await Promise.all([
      this.prisma.dailyChallengeRun.findUnique({ where: { userId_day: { userId, day: challenge.day } } }),
      this.finishedCount(challenge.day),
      this.prisma.dailyChallengeRun.findMany({
        where: { day: challenge.day, timeMs: { not: null } },
        orderBy: [{ timeMs: 'asc' }, { finishedAt: 'asc' }, { userId: 'asc' }],
        take: 20,
        include: { user: { select: { username: true, avatar: true } } },
      }),
      this.unclaimed(userId, challenge.day),
    ]);
    const nowMs = now.getTime();
    const waiting = unclaimed.filter((r) => claimableAt(r.day) > nowMs);
    return {
      ...challenge,
      // The board stays secret until the attempt is started (one try a day); a memory
      // deck never leaves the server (its cards are revealed one flip at a time).
      seed: mine && challenge.game !== 'memory' ? challenge.seed : null,
      nextResetAt: nextLocalMidnight(now).getTime(),
      finishCoins: FINISH_COINS,
      rewards: REWARD_TABLE,
      /** Rank prizes are full from this many finishers on (fewer: a share). */
      fullField: FULL_FIELD,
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
      pending: await Promise.all(unclaimed.filter((r) => claimableAt(r.day) <= nowMs).map((r) => this.rewardOf(r))),
      /** Finished days whose ranks aren't final yet (late runs may still finish): rewards open then. */
      resultsAt: waiting.length ? Math.max(...waiting.map((r) => claimableAt(r.day))) : null,
    };
  }

  /**
   * The run starts now and the board (seed) is revealed: one attempt per day, the clock is on
   * the server. Calling it again shortly after (the play screen does) returns the same open run.
   */
  async start(userId: number, now = new Date()) {
    const challenge = dailyChallengeFor(localDayKey(now));
    try {
      await this.prisma.dailyChallengeRun.create({ data: { userId, day: challenge.day, gameType: challenge.game, startedAt: now } });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      const open = await this.prisma.dailyChallengeRun.findUnique({ where: { userId_day: { userId, day: challenge.day } } });
      if (open && !open.finishedAt && now.getTime() - open.startedAt.getTime() < START_REUSE_MS) {
        return { ...this.reveal(challenge), startedAt: open.startedAt.getTime() };
      }
      throw new BadRequestException('Bugünkü hakkını kullandın. Yarın yeni bir oyun gelecek!');
    }
    return { ...this.reveal(challenge), startedAt: now.getTime() };
  }

  /** What the play screen gets: everything but a memory deck's seed. */
  private reveal(challenge: ReturnType<typeof dailyChallengeFor>) {
    return challenge.game === 'memory' ? { ...challenge, seed: 0 } : challenge;
  }

  /** Memory: a card of the open run turned up; its face is revealed only now. */
  async flip(userId: number, card: number, now = new Date()) {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const run = await tx.dailyChallengeRun.findFirst({
        where: { userId, finishedAt: null, gameType: 'memory', startedAt: { gte: new Date(now.getTime() - MAX_RUN_MS) } },
        orderBy: { startedAt: 'desc' },
      });
      if (!run) throw new BadRequestException('Açık bir Günün Oyunu denemen yok.');
      const challenge = dailyChallengeFor(run.day);
      const faces = memoryFaces(challenge.seed, challenge.size, userId);
      const log = parseFlips(run.flipLog);
      // The server's clock times this run, so the flips carry no client time.
      const error = addFlip(faces, log, card, null, now.getTime());
      if (error) throw new BadRequestException(error);
      await tx.dailyChallengeRun.update({ where: { userId_day: { userId, day: run.day } }, data: { flipLog: JSON.stringify(log) } });
      return { face: faces[card] };
    });
  }

  async finish(userId: number, dto: FinishChallengeDto, now = new Date()) {
    // The open run is the latest unfinished one (a run started at 23:59 may end after midnight).
    const run = await this.prisma.dailyChallengeRun.findFirst({
      where: { userId, finishedAt: null, startedAt: { gte: new Date(now.getTime() - MAX_RUN_MS) } },
      orderBy: { startedAt: 'desc' },
    });
    if (!run) throw new BadRequestException('Açık bir Günün Oyunu denemen yok.');
    // A run counts for the day it started; that day's ranks become final a little after midnight.
    if (now.getTime() > finishDeadline(run.day, run.startedAt.getTime())) throw new BadRequestException('Bu denemenin süresi doldu.');

    const challenge = dailyChallengeFor(run.day);
    const game = run.gameType as DailyChallengeGame;
    let mistakes = dto.mistakes;
    let moves = dto.moves;
    // Proof that the board was really solved (jigsaw: only the time floor below).
    if (game === 'sudoku') {
      if (!isSolvedSudoku(createSudoku(challenge.seed, challenge.size).puzzle, dto.grid)) throw new BadRequestException('Çözüm doğrulanamadı.');
    } else if (game === 'memory') {
      // The flips the server revealed are the whole solve.
      const faces = memoryFaces(challenge.seed, challenge.size, userId);
      const log = parseFlips(run.flipLog);
      if (!boardCleared(faces, log)) {
        flagCheat(this.prisma, userId, 'daily_proof', 'memory flips ' + log.length);
        throw new BadRequestException('Çözüm doğrulanamadı.');
      }
      const state = flipState(faces, log);
      mistakes = state.mistakes;
      moves = state.turns;
    } else if (game === 'jigsaw') {
      if (!plausibleJoins(dto.joins, challenge.size, now.getTime() - run.startedAt.getTime())) {
        flagCheat(this.prisma, userId, 'daily_proof', 'jigsaw joins ' + (dto.joins?.length ?? 0));
        throw new BadRequestException('Çözüm doğrulanamadı.');
      }
    }

    const elapsed = now.getTime() - run.startedAt.getTime();
    const floor = minTimeMs(game, challenge.size, mistakes);
    // Nobody solves the board this fast (the server clock even includes the countdown).
    if (elapsed < floor) {
      flagCheat(this.prisma, userId, 'daily_time', game + ' ' + Math.round(elapsed / 1000) + ' s < ' + Math.round(floor / 1000) + ' s');
      throw new BadRequestException('Bu süre gerçekçi değil.');
    }
    // Sudoku mistakes are self-reported: they can only make the time longer.
    const penalty = game === 'sudoku' ? mistakes * SUDOKU_PENALTY_MS : 0;
    // The client's time is used when it agrees with the server; it can never be much faster.
    const timeMs = Math.min(
      MAX_RUN_MS,
      Math.round(Math.max(dto.timeMs, elapsed + penalty - START_ALLOWANCE_MS - CLOCK_TOLERANCE_MS, floor + penalty)),
    );

    const done = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.dailyChallengeRun.updateMany({
        where: { userId, day: run.day, finishedAt: null },
        // Nothing is paid now: the finish coins come with the rank reward once the day is over
        // and its ranking is final (finishCoins stays 0 until then = not paid yet).
        data: { finishedAt: now, timeMs, mistakes, moves },
      });
      return updated.count > 0;
    });
    if (!done) throw new BadRequestException('Bu deneme zaten kaydedildi.');

    const fresh = await this.prisma.dailyChallengeRun.findUniqueOrThrow({ where: { userId_day: { userId, day: run.day } } });
    return { run: await this.runView(fresh), coins: FINISH_COINS, user: await this.users.publicProfile(userId) };
  }

  /** Rank rewards of finished days (usually yesterday) that weren't collected yet. */
  async claim(userId: number, now = new Date()) {
    const today = localDayKey(now);
    const unclaimed = await this.prisma.dailyChallengeRun.findMany({
      where: { userId, day: { lt: today }, timeMs: { not: null }, claimedAt: null },
      orderBy: { day: 'asc' },
    });
    // Ranks of a day are final only once its last run can no longer finish.
    const runs = unclaimed.filter((r) => claimableAt(r.day) <= now.getTime());
    if (!runs.length) {
      if (unclaimed.length) throw new BadRequestException('Sonuçlar henüz kesinleşmedi. Biraz sonra tekrar dene.');
      throw new BadRequestException('Alınacak bir Günün Oyunu ödülün yok.');
    }
    const claimed: PendingReward[] = [];
    for (const run of runs) {
      const reward = await this.rewardOf(run);
      const ok = await this.prisma.$transaction(async (tx) => {
        const marked = await tx.dailyChallengeRun.updateMany({
          where: { userId, day: run.day, claimedAt: null },
          data: { claimedAt: new Date(), finalRank: reward.rank, rewardCoins: reward.coins - reward.finishCoins, rewardGems: reward.gems, finishCoins: run.finishCoins || reward.finishCoins },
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

  /** 1-based rank among the day's finishers; equal times go to whoever finished first. */
  private async rankOf(run: RankedRun) {
    const { day, userId } = run;
    const timeMs = run.timeMs!;
    const finishedAt = run.finishedAt!;
    const ahead = await this.prisma.dailyChallengeRun.count({
      where: {
        day,
        OR: [
          { timeMs: { lt: timeMs } },
          { timeMs, finishedAt: { lt: finishedAt } },
          { timeMs, finishedAt, userId: { lt: userId } },
        ],
      },
    });
    return ahead + 1;
  }

  private async runView(run: RankedRun & { gameType: string; startedAt: Date; mistakes: number; finishCoins: number }) {
    const finished = run.timeMs !== null;
    const [rank, total] = finished ? await Promise.all([this.rankOf(run), this.finishedCount(run.day)]) : [null, null];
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

  private async rewardOf(run: RankedRun & { gameType: string; finishCoins: number }): Promise<PendingReward> {
    const [rank, total] = await Promise.all([this.rankOf(run), this.finishedCount(run.day)]);
    const r = rankReward(rank, total);
    // Runs from before this rule got their finish coins on the spot (finishCoins > 0).
    const finishCoins = run.finishCoins > 0 ? 0 : FINISH_COINS;
    return { day: run.day, game: run.gameType, timeMs: run.timeMs!, rank, total, coins: r.coins + finishCoins, gems: r.gems, finishCoins };
  }

  /** Finished runs of the last 30 days whose rank reward wasn't collected yet. */
  private unclaimed(userId: number, today: string) {
    return this.prisma.dailyChallengeRun.findMany({
      where: { userId, day: { lt: today, gte: new Date(new Date(`${today}T00:00:00Z`).getTime() - 30 * DAY_MS).toISOString().slice(0, 10) }, timeMs: { not: null }, claimedAt: null },
      orderBy: { day: 'asc' },
    });
  }
}

interface RankedRun {
  userId: number;
  day: string;
  timeMs: number | null;
  finishedAt: Date | null;
}

interface PendingReward {
  day: string;
  game: string;
  timeMs: number;
  rank: number;
  total: number;
  /** All coins of the day: rank reward + finish coins. */
  coins: number;
  gems: number;
  /** The finish coins inside coins (0 for runs paid at finish under the old rule). */
  finishCoins: number;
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
    // Closing today's game (e.g. sudoku) closes its Günün Oyunu too.
    const why = closedReason(dailyChallengeFor(localDayKey()).game, 'dailyChallenge');
    if (why) throw new ForbiddenException(why);
    return this.challenge.start(user.id);
  }

  @Throttle(LIMIT.flip)
  @Post('flip')
  flip(@CurrentUser() user: AuthUser, @Body() dto: FlipChallengeDto) {
    return this.challenge.flip(user.id, dto.card);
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


