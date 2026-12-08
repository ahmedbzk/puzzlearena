import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import { LIVE } from '../live/live-config';
import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Logger,
  Module,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { previousMonthKey } from '../common/time';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { tierFor } from '../users/progression';
import { UsersService } from '../users/users.service';
import {
  PASS_TIERS,
  Track,
  describeReward,
  rewardFor,
  seasonName,
  seasonWindow,
  softResetRating,
} from './season-pass';
import { currentSeasonKey } from './season-xp';

const STATE_KEY = 'season';
const ROLLOVER_CHECK_MS = 10 * 60_000;

/** Runs a claim; a parallel duplicate caught by the unique index gets a clear 400 instead of a 500. */
async function onceOnly<T>(message: string, claim: () => Promise<T>): Promise<T> {
  try {
    return await claim();
  } catch (e) {
    if (isUniqueViolation(e)) throw new BadRequestException(message);
    throw e;
  }
}

@Injectable()
export class SeasonsService implements OnApplicationBootstrap, OnModuleDestroy {
  private log = new Logger('Seasons');
  private timer?: ReturnType<typeof setInterval>;
  private rolling = false;

  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  // ------------------------------------------------------------ season pass

  async current(userId: number) {
    const key = currentSeasonKey();
    const [progress, claims, results] = await Promise.all([
      this.prisma.seasonProgress.findUnique({ where: { userId_seasonKey: { userId, seasonKey: key } } }),
      this.prisma.seasonClaim.findMany({ where: { userId, seasonKey: key }, select: { tier: true, track: true } }),
      this.prisma.seasonResult.findMany({
        where: { userId, seasonKey: previousMonthKey(key) },
        orderBy: { gameType: 'asc' },
      }),
    ]);
    const xp = progress?.xp ?? 0;
    const tier = Math.min(PASS_TIERS, Math.floor(xp / LIVE.economy.passXpPerTier));
    const claimed = new Set(claims.map((c) => `${c.tier}:${c.track}`));
    return {
      key,
      name: seasonName(key),
      endsAt: seasonWindow(key).end.getTime(),
      xp,
      tier,
      maxTier: PASS_TIERS,
      xpPerTier: LIVE.economy.passXpPerTier,
      premium: progress?.premium ?? false,
      /** Premium pass price in gems. */
      premiumPrice: LIVE.economy.passPremiumGems,
      premiumCurrency: 'gems' as const,
      tiers: Array.from({ length: PASS_TIERS }, (_, i) => {
        const t = i + 1;
        return {
          tier: t,
          free: describeReward(rewardFor('free', t)),
          premium: describeReward(rewardFor('premium', t)),
          freeClaimed: claimed.has(`${t}:free`),
          premiumClaimed: claimed.has(`${t}:premium`),
          unlocked: t <= tier,
        };
      }),
      lastSeason: results.length
        ? {
            key: results[0].seasonKey,
            name: seasonName(results[0].seasonKey),
            results: results.map((r) => ({
              gameType: r.gameType,
              finalRating: r.finalRating,
              peakRating: r.peakRating,
              tier: r.tier,
              rewardCoins: r.rewardCoins,
            })),
          }
        : null,
    };
  }

  async buyPremium(userId: number) {
    if (!LIVE.flags.market) throw new ServiceUnavailableException('Market şu an kapalı.');
    const seasonKey = currentSeasonKey();
    const already = 'Premium sezon biletin zaten açık.';
    await this.prisma.$transaction(async (tx) => {
      await tx.seasonProgress.upsert({
        where: { userId_seasonKey: { userId, seasonKey } },
        create: { userId, seasonKey, xp: 0 },
        update: {},
      });
      // Conditional update: parallel purchases can't both flip the flag.
      const flipped = await tx.seasonProgress.updateMany({
        where: { userId, seasonKey, premium: false },
        data: { premium: true },
      });
      if (flipped.count === 0) throw new BadRequestException(already);
      // Throws 400 (not enough gems) and rolls everything back.
      await applyGems(tx, userId, -LIVE.economy.passPremiumGems, 'season_pass', seasonKey, `${seasonName(seasonKey)} premium bilet`);
    });
    return this.withProfile(userId);
  }

  async claim(userId: number, tier: number, track: Track) {
    if (!Number.isInteger(tier) || tier < 1 || tier > PASS_TIERS) throw new BadRequestException('Geçersiz kademe.');
    const view = await this.current(userId);
    const seasonKey = view.key;
    const row = view.tiers[tier - 1];
    if (!row.unlocked) throw new BadRequestException('Bu kademeye henüz ulaşmadın.');
    if (track === 'premium' && !view.premium) throw new BadRequestException('Bu ödül için premium sezon bileti gerekiyor.');
    const already = 'Bu ödülü zaten aldın.';
    if (track === 'free' ? row.freeClaimed : row.premiumClaimed) throw new BadRequestException(already);

    const reward = rewardFor(track, tier);
    const label = `${seasonName(seasonKey)} · ${tier}. kademe (${track === 'free' ? 'ücretsiz' : 'premium'})`;
    await onceOnly(already, () =>
      this.prisma.$transaction(async (tx) => {
        await tx.seasonClaim.create({ data: { userId, seasonKey, tier, track } });
        if (reward.kind === 'coins') {
          await applyCoins(tx, userId, reward.amount, 'season_reward', `${seasonKey}:${tier}:${track}`, label);
        } else {
          const owned = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId: reward.itemId } } });
          if (!owned) await tx.userItem.create({ data: { userId, itemId: reward.itemId, pricePaid: 0 } });
        }
      }),
    );
    return { reward: describeReward(reward), ...(await this.withProfile(userId)) };
  }

  private async withProfile(userId: number) {
    const [season, user] = await Promise.all([this.current(userId), this.users.publicProfile(userId)]);
    return { season, user };
  }

  // ------------------------------------------------------------ rollover

  onApplicationBootstrap() {
    void this.checkRollover();
    this.timer = setInterval(() => void this.checkRollover(), ROLLOVER_CHECK_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** Closes the stored season when the calendar month has moved on. Safe to run any number of times. */
  async checkRollover(): Promise<void> {
    if (this.rolling) return;
    this.rolling = true;
    try {
      const now = currentSeasonKey();
      const state = await this.prisma.appState.findUnique({ where: { key: STATE_KEY } });
      if (!state) {
        await this.prisma.appState.create({ data: { key: STATE_KEY, value: now } });
        this.log.log(`İlk sezon kaydedildi: ${now}`);
        return;
      }
      if (state.value === now) return;
      await this.closeSeason(state.value);
      // Updated last: if anything above failed, the next check retries (finished users are skipped).
      await this.prisma.appState.update({ where: { key: STATE_KEY }, data: { value: now } });
      this.log.log(`Sezon ${state.value} kapandı, yeni sezon: ${now}`);
    } catch (e) {
      this.log.error(`Sezon geçişi başarısız: ${(e as Error).message}`);
    } finally {
      this.rolling = false;
    }
  }

  /** Writes league results + rewards for `seasonKey` and soft-resets ratings, one transaction per row. */
  private async closeSeason(seasonKey: string) {
    const { start, end } = seasonWindow(seasonKey);
    const activeRows = await this.prisma.$queryRaw<{ userId: number; gameType: string }[]>`
      SELECT DISTINCT mp.user_id AS userId, m.game_type AS gameType
      FROM match_players mp JOIN matches m ON m.id = mp.match_id
      WHERE m.ranked = 1 AND mp.user_id IS NOT NULL AND m.created_at >= ${start} AND m.created_at < ${end}
    `;
    const active = new Set(activeRows.map((r) => `${Number(r.userId)}:${r.gameType}`));
    const done = new Set(
      (await this.prisma.seasonResult.findMany({ where: { seasonKey }, select: { userId: true, gameType: true } })).map(
        (r) => `${r.userId}:${r.gameType}`,
      ),
    );
    const ratings = await this.prisma.userRating.findMany({ select: { userId: true, gameType: true, rating: true } });
    // One league reward per player and season: for the game where they reached the best league.
    const bestGame = new Map<number, { gameType: string; coins: number }>();
    for (const r of ratings) {
      if (!active.has(`${r.userId}:${r.gameType}`)) continue;
      const coins = LIVE.economy.seasonEndCoins[tierFor(r.rating).tier] ?? 0;
      const cur = bestGame.get(r.userId);
      if (!cur || coins > cur.coins) bestGame.set(r.userId, { gameType: r.gameType, coins });
    }
    let written = 0;
    for (const { userId, gameType } of ratings) {
      const id = `${userId}:${gameType}`;
      if (done.has(id)) continue;
      try {
        await this.prisma.$transaction(async (tx) => {
          // Fresh read inside the transaction, so a match finishing right now isn't overwritten.
          const r = await tx.userRating.findUniqueOrThrow({ where: { userId_gameType: { userId, gameType } } });
          const tier = tierFor(r.rating).tier;
          const rewardCoins = active.has(id) && bestGame.get(userId)?.gameType === gameType ? (LIVE.economy.seasonEndCoins[tier] ?? 0) : 0;
          const reset = softResetRating(r.rating);
          // Primary key (user, season, game) makes a second run fail here and roll back.
          await tx.seasonResult.create({
            data: { userId, seasonKey, gameType, finalRating: r.rating, peakRating: r.peakRating, tier, rewardCoins },
          });
          if (rewardCoins > 0) {
            await applyCoins(tx, userId, rewardCoins, 'season_end', `${seasonKey}:${gameType}`, `${seasonName(seasonKey)} · ${tier} lig ödülü`);
          }
          await tx.userRating.update({
            where: { userId_gameType: { userId, gameType } },
            data: { rating: reset, peakRating: reset },
          });
        });
        written++;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    this.log.log(`Sezon ${seasonKey}: ${written} lig sonucu yazıldı.`);
  }
}

@Controller('seasons')
@UseGuards(AuthGuard)
export class SeasonsController {
  constructor(private seasons: SeasonsService) {}

  @Get('current')
  current(@CurrentUser() user: AuthUser) {
    return this.seasons.current(user.id);
  }

  @Throttle(LIMIT.spend)
  @Post('premium')
  premium(@CurrentUser() user: AuthUser) {
    return this.seasons.buyPremium(user.id);
  }

  @Throttle(LIMIT.claim)
  @Post('claim/:tier')
  claim(@CurrentUser() user: AuthUser, @Param('tier') tier: string, @Query('track') track?: string) {
    if (track !== undefined && track !== 'free' && track !== 'premium') throw new BadRequestException('Geçersiz ödül yolu.');
    return this.seasons.claim(user.id, Number(tier), track === 'premium' ? 'premium' : 'free');
  }
}

@Module({ controllers: [SeasonsController], providers: [SeasonsService] })
export class SeasonsModule {}
