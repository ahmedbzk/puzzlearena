import { Injectable, NotFoundException } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { GAMES, START_RATING, UNRANKED_REQUIRED, levelInfo, tierFor } from './progression';
import { energyView } from './energy';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  /** Everything the client needs to show the signed-in player. */
  async publicProfile(userId: number) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');
    return this.toPublic(user);
  }

  async toPublic(user: User) {
    const [ratings, counts, equipped] = await Promise.all([
      this.prisma.userRating.findMany({ where: { userId: user.id } }),
      this.prisma.$queryRaw<{ gameType: string; ranked: number; played: bigint; wins: bigint }[]>`
        SELECT m.game_type AS gameType, m.ranked AS ranked, COUNT(*) AS played, SUM(mp.placement = 1) AS wins
        FROM match_players mp JOIN matches m ON m.id = mp.match_id
        WHERE mp.user_id = ${user.id}
        GROUP BY m.game_type, m.ranked
      `,
      this.prisma.item.findMany({
        where: { id: { in: [user.frameItemId, user.tableItemId].filter((x): x is string => !!x) } },
      }),
    ]);
    const count = (game: string, ranked: boolean) => {
      const row = counts.find((c) => c.gameType === game && Boolean(Number(c.ranked)) === ranked);
      return { played: Number(row?.played ?? 0), wins: Number(row?.wins ?? 0) };
    };

    const games = Object.fromEntries(
      GAMES.map((g) => {
        const r = ratings.find((x) => x.gameType === g.id);
        const rating = r?.rating ?? START_RATING;
        const unranked = count(g.id, false);
        const ranked = count(g.id, true);
        return [
          g.id,
          {
            id: g.id,
            name: g.name,
            available: g.available,
            rankedModes: g.rankedModes,
            rating,
            peakRating: r?.peakRating ?? START_RATING,
            ...tierFor(rating),
            unrankedPlayed: unranked.played,
            rankedPlayed: ranked.played,
            wins: unranked.wins + ranked.wins,
            unrankedRequired: UNRANKED_REQUIRED,
            rankedUnlocked: unranked.played >= UNRANKED_REQUIRED,
            rank: null as number | null,
          },
        ];
      }),
    );

    // Ladder position per game (only once the player is on that game's ladder).
    for (const g of Object.values(games)) {
      // No place on the ladder before the first ranked match ("#1" with 0 ranked games).
      (g as { rank: number | null }).rank = g.rankedUnlocked && g.rankedPlayed > 0 ? await this.ladderRank(g.id, g.rating) : null;
    }

    const frame = equipped.find((i) => i.id === user.frameItemId);
    const table = equipped.find((i) => i.id === user.tableItemId);
    return {
      id: user.id,
      username: user.username,
      avatar: user.avatar,
      frame: frame ? { id: frame.id, value: frame.value } : null,
      table: table ? { id: table.id, value: table.value } : null,
      coins: user.coins,
      gems: user.gems,
      energy: energyView({ energy: user.energy, at: user.energyAt, day: user.energyDay }, new Date()),
      ...levelInfo(user.xp),
      games,
      steamLinked: !!user.steamId,
      email: user.email,
      emailVerified: !!user.emailVerifiedAt,
      hasPassword: !!user.passwordHash,
      onboarded: user.onboarded,
      role: user.role,
      createdAt: user.createdAt,
    };
  }

  /**
   * 1 + number of ladder players with a higher rating in this game.
   * Same eligibility as the leaderboard: UNRANKED_REQUIRED unranked matches and at least one ranked match.
   */
  private async ladderRank(gameType: string, rating: number): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ c: bigint }[]>`
      SELECT COUNT(*) AS c FROM (
        SELECT u.id, COALESCE(r.rating, ${START_RATING}) AS rating
        FROM users u
        JOIN match_players mp ON mp.user_id = u.id
        JOIN matches m ON m.id = mp.match_id AND m.game_type = ${gameType}
        LEFT JOIN user_ratings r ON r.user_id = u.id AND r.game_type = ${gameType}
        GROUP BY u.id, r.rating
        HAVING SUM(m.ranked = 0) >= ${UNRANKED_REQUIRED} AND SUM(m.ranked = 1) > 0
        UNION ALL
        SELECT u.id, r.rating FROM users u JOIN user_ratings r ON r.user_id = u.id AND r.game_type = ${gameType} WHERE u.role = 'bot'
      ) ladder
      WHERE ladder.rating > ${rating}
    `;
    return Number(row?.c ?? 0) + 1;
  }
}
