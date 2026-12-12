import { Controller, DefaultValuePipe, Get, Module, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { gameById } from '../users/progression';
import { LIVE } from '../live/live-config';
import { MAX_ENERGY, PICTURES, PRIVATE_MODES, QUEUES, ROYALE_ROUNDS, RUSH_DURATION_MS, RUSH_SIZES } from './arena.config';
import { ArenaGateway } from './arena.gateway';
import { ArenaService } from './arena.service';
import { ChatModule } from '../chat/chat.module';

function clampLimit(n: number): number {
  return Math.min(100, Math.max(1, n || 20));
}

/** Read-only arena info: today's puzzle, daily/rush leaderboards, who is online. */
@Controller('arena')
@UseGuards(AuthGuard)
export class ArenaController {
  constructor(
    private arena: ArenaService,
    private prisma: PrismaService,
  ) {}

  /** Open room lobbies (OYNA → Açık Odalar), optionally for one game. */
  @Get('rooms')
  rooms(@Query('game') game?: string) {
    const g = game ? gameById(game)?.id : undefined;
    return { rooms: this.arena.listRooms(g) };
  }

  @Get('info')
  info() {
    return {
      ...this.arena.status(),
      queues: QUEUES,
      royaleRounds: ROYALE_ROUNDS,
      rush: { durationMs: RUSH_DURATION_MS, sizes: RUSH_SIZES },
      privateModes: PRIVATE_MODES,
      attack: { cost: LIVE.economy.attackCost, maxEnergy: MAX_ENERGY },
      pictures: PICTURES,
    };
  }

  @Get('daily')
  async daily(
    @CurrentUser() user: AuthUser,
    @Query('game') game = 'jigsaw',
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    const g = gameById(game)?.id ?? 'jigsaw';
    const today = this.arena.daily(g);
    const [rows, mine, total] = await Promise.all([
      this.prisma.dailyResult.findMany({
        where: { gameType: g, day: today.day },
        orderBy: [{ timeMs: 'asc' }, { createdAt: 'asc' }],
        take: clampLimit(limit),
        include: { user: { select: { username: true, avatar: true } } },
      }),
      this.prisma.dailyResult.findUnique({ where: { userId_gameType_day: { userId: user.id, gameType: g, day: today.day } } }),
      this.prisma.dailyResult.count({ where: { gameType: g, day: today.day } }),
    ]);
    const myRank = mine
      ? (await this.prisma.dailyResult.count({ where: { gameType: g, day: today.day, timeMs: { lt: mine.timeMs } } })) + 1
      : null;
    return {
      ...today,
      total,
      me: mine ? { timeMs: mine.timeMs, rank: myRank, matchId: mine.matchId } : null,
      rows: rows.map((r, i) => ({
        position: i + 1,
        userId: r.userId,
        username: r.user.username,
        avatar: r.user.avatar,
        timeMs: r.timeMs,
      })),
    };
  }

  @Get('rush')
  async rush(
    @CurrentUser() user: AuthUser,
    @Query('game') game = 'jigsaw',
    @Query('period') period = 'all',
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    const g = gameById(game)?.id ?? 'jigsaw';
    const since = period === 'week' ? new Date(Date.now() - 7 * 86_400_000) : new Date(0);
    const rows = await this.prisma.$queryRaw<{ userId: number; username: string; avatar: string; score: number; pieces: number }[]>`
      SELECT u.id AS userId, u.username, u.avatar, best.score, MAX(r.pieces) AS pieces
      FROM (
        SELECT user_id, MAX(score) AS score FROM rush_results
        WHERE game_type = ${g} AND created_at >= ${since}
        GROUP BY user_id
      ) best
      JOIN rush_results r ON r.user_id = best.user_id AND r.score = best.score AND r.game_type = ${g} AND r.created_at >= ${since}
      JOIN users u ON u.id = best.user_id
      GROUP BY u.id, u.username, u.avatar, best.score
      ORDER BY best.score DESC, pieces DESC
      LIMIT ${clampLimit(limit)}
    `;
    const mine = await this.prisma.rushResult.findFirst({
      where: { userId: user.id, gameType: g },
      orderBy: [{ score: 'desc' }, { pieces: 'desc' }],
    });
    return {
      game: g,
      period,
      me: mine ? { score: mine.score, pieces: mine.pieces } : null,
      rows: rows.map((r, i) => ({
        position: i + 1,
        userId: r.userId,
        username: r.username,
        avatar: r.avatar,
        score: Number(r.score),
        pieces: Number(r.pieces),
      })),
    };
  }
}

@Module({
  imports: [ChatModule],
  controllers: [ArenaController],
  providers: [ArenaService, ArenaGateway],
  exports: [ArenaService],
})
export class ArenaModule {}
