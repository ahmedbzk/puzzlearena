import { BadRequestException, Controller, DefaultValuePipe, Get, Injectable, Module, ParseIntPipe, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { START_RATING, TIERS, UNRANKED_REQUIRED, gameById, levelInfo, tierFor } from '../users/progression';

@Injectable()
export class LeaderboardService {
  constructor(private prisma: PrismaService) {}

  /** Each registered player's best finishing time in a game mode, fastest first. */
  async fastest(game: string, mode: number, limit: number) {
    const rows = await this.prisma.$queryRaw<
      { userId: number; username: string; avatar: string; bestMs: number; races: bigint }[]
    >`
      SELECT u.id AS userId, u.username, u.avatar,
             MIN(mp.finish_time_ms) AS bestMs, COUNT(*) AS races
      FROM match_players mp
      JOIN matches m ON m.id = mp.match_id
      JOIN users u ON u.id = mp.user_id
      WHERE m.game_type = ${game} AND m.mode = ${mode} AND mp.finish_time_ms IS NOT NULL
        AND m.kind NOT IN ('rush', 'royale') AND mp.practice = 0 AND m.variant = 'classic'
      GROUP BY u.id, u.username, u.avatar
      ORDER BY bestMs ASC
      LIMIT ${limit}
    `;
    return rows.map((r, i) => ({
      position: i + 1,
      userId: r.userId,
      username: r.username,
      avatar: r.avatar,
      bestMs: Number(r.bestMs),
      races: Number(r.races),
    }));
  }

  /** Ranked ladder of one game: players who finished that game's unranked placement matches. */
  /** tier: one league only (Bronz … Elmas); positions stay the overall ladder positions. */
  async rating(game: string, limit: number, tier?: string) {
    const t = TIERS.findIndex((x) => x.name === tier);
    const lo = t >= 0 ? TIERS[t].min : -1;
    const hi = t >= 0 && TIERS[t + 1] ? TIERS[t + 1].min : 1_000_000;
    const rows = await this.prisma.$queryRaw<
      { userId: number; username: string; avatar: string; rating: number | null; ranked: bigint; pos: bigint }[]
    >`
      SELECT * FROM (
      SELECT ladder.*, ROW_NUMBER() OVER (ORDER BY COALESCE(rating, ${START_RATING}) DESC, ranked DESC) AS pos FROM (
        SELECT u.id AS userId, u.username, u.avatar, r.rating,
               SUM(m.ranked = 1) AS ranked
        FROM users u
        JOIN match_players mp ON mp.user_id = u.id
        JOIN matches m ON m.id = mp.match_id AND m.game_type = ${game}
        LEFT JOIN user_ratings r ON r.user_id = u.id AND r.game_type = ${game}
        GROUP BY u.id, u.username, u.avatar, r.rating
        HAVING SUM(m.ranked = 0) >= ${UNRANKED_REQUIRED} AND SUM(m.ranked = 1) > 0
        UNION ALL
        -- League players (role bot): on the ladder with their rating, no match rows needed.
        SELECT u.id, u.username, u.avatar, r.rating, 8 + (u.id * 37) % 160 AS ranked
        FROM users u
        JOIN user_ratings r ON r.user_id = u.id AND r.game_type = ${game}
        WHERE u.role = 'bot'
      ) ladder
      ) ranked_ladder
      WHERE COALESCE(rating, ${START_RATING}) >= ${lo} AND COALESCE(rating, ${START_RATING}) < ${hi}
      ORDER BY pos
      LIMIT ${limit}
    `;
    return rows.map((r) => {
      const rating = r.rating ?? START_RATING;
      return {
        position: Number(r.pos),
        userId: r.userId,
        username: r.username,
        avatar: r.avatar,
        rating,
        rankedPlayed: Number(r.ranked),
        ...tierFor(rating),
      };
    });
  }

  async topXp(limit: number) {
    const users = await this.prisma.user.findMany({ orderBy: { xp: 'desc' }, take: limit });
    return users.map((u, i) => ({
      position: i + 1,
      userId: u.id,
      username: u.username,
      avatar: u.avatar,
      ...levelInfo(u.xp),
    }));
  }
}

const clampLimit = (n: number) => Math.min(100, Math.max(1, n));
const checkGame = (game: string) => {
  if (!gameById(game)) throw new BadRequestException('Bilinmeyen oyun.');
  return game;
};

@Controller('leaderboard')
export class LeaderboardController {
  constructor(private leaderboard: LeaderboardService) {}

  @Get()
  fastest(
    @Query('game', new DefaultValuePipe('jigsaw')) game: string,
    @Query('mode', new DefaultValuePipe(48), ParseIntPipe) mode: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.leaderboard.fastest(checkGame(game), mode, clampLimit(limit));
  }

  @Get('rating')
  rating(
    @Query('game', new DefaultValuePipe('jigsaw')) game: string,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('tier') tier?: string,
  ) {
    return this.leaderboard.rating(checkGame(game), clampLimit(limit), tier);
  }

  @Get('xp')
  xp(@Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number) {
    return this.leaderboard.topXp(clampLimit(limit));
  }
}

@Module({ controllers: [LeaderboardController], providers: [LeaderboardService] })
export class LeaderboardModule {}
