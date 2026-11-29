import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  START_RATING,
  UNRANKED_REQUIRED,
  coinsForResult,
  gameById,
  levelInfo,
  ratingChangeFor,
  tierFor,
  xpForResult,
} from '../users/progression';
import { applyCoins } from '../users/coin-ledger';
import { ONLINE_ENABLED } from '../users/progression';
import { UsersService } from '../users/users.service';
import { SubmitMatchDto } from './matches.dto';

/** Faster than this per piece is not humanly possible → reject as invalid. */
const MIN_MS_PER_PIECE = 250;

@Injectable()
export class MatchesService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  /**
   * Stores a finished race reported by the client.
   *
   * NOTE: while rivals are client-side bots the client is trusted for the
   * result. Once the realtime server runs matches it will write results itself.
   */
  async submit(userId: number, dto: SubmitMatchDto) {
    const game = gameById(dto.gameType);
    if (!game?.available) throw new BadRequestException('Bu oyun henüz açılmadı.');

    const players = dto.standings.filter((s) => s.isPlayer);
    if (players.length !== 1) throw new BadRequestException('Sonuçta tam olarak bir oyuncu olmalı.');
    const me = players[0];
    const placement = dto.standings.indexOf(me) + 1;
    const finished = me.finishedAt !== null && me.finishedAt !== undefined;

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');

    if (dto.ranked && !ONLINE_ENABLED) {
      throw new BadRequestException('Dereceli maçlar sadece online modda, gerçek oyunculara karşı oynanır.');
    }

    if (dto.ranked) {
      // The unlock rule is per game: unranked matches of another game don't count.
      const unranked = await this.prisma.matchPlayer.count({
        where: { userId, match: { ranked: false, gameType: dto.gameType } },
      });
      if (unranked < UNRANKED_REQUIRED) {
        throw new ForbiddenException(`Bu oyunda dereceli için önce ${UNRANKED_REQUIRED} derecesiz maç oynamalısın.`);
      }
      if (!(game.rankedModes as readonly number[]).includes(dto.mode)) {
        throw new BadRequestException('Bu mod derecelide oynanamaz.');
      }
      if (dto.picture === 'custom') throw new BadRequestException('Derecelide kendi resmin kullanılamaz.');
    }

    if (finished && me.finishedAt! < dto.pieceCount * MIN_MS_PER_PIECE) {
      throw new BadRequestException('Geçersiz süre.');
    }

    const current = await this.prisma.userRating.findUnique({
      where: { userId_gameType: { userId, gameType: dto.gameType } },
    });
    const ratingBefore = current?.rating ?? START_RATING;

    const now = new Date();
    const startedAt = new Date(dto.startedAt);
    // Clamp an obviously wrong client clock to something sensible.
    const safeStart = Math.abs(now.getTime() - startedAt.getTime()) > 6 * 3600_000 ? now : startedAt;

    const xpGained = xpForResult(dto.pieceCount, placement, finished, dto.ranked);
    const coinsGained = coinsForResult(dto.pieceCount, placement, finished, dto.ranked);
    const ratingChange = dto.ranked ? ratingChangeFor(placement, dto.standings.length, dto.pieceCount) : null;
    const ratingAfter = Math.max(0, ratingBefore + (ratingChange ?? 0));
    const winner = dto.standings[0];

    const match = await this.prisma.$transaction(async (tx) => {
      const created = await tx.match.create({
        data: {
          gameType: dto.gameType,
          ranked: dto.ranked,
          mode: dto.mode,
          pieceCount: dto.pieceCount,
          seed: dto.seed >>> 0,
          picture: dto.picture,
          playerCount: dto.standings.length,
          winnerName: winner.isPlayer ? user.username : winner.name,
          winnerUserId: winner.isPlayer ? userId : null,
          durationMs: winner.finishedAt ?? null,
          startedAt: safeStart,
          endedAt: now,
          players: {
            create: dto.standings.map((s, i) => ({
              userId: s.isPlayer ? userId : null,
              isBot: !s.isPlayer,
              name: s.isPlayer ? user.username : s.name,
              avatar: s.isPlayer ? user.avatar : (s.avatar ?? ''),
              placement: i + 1,
              finishTimeMs: s.finishedAt ?? null,
              progress: Math.round(s.progress * 1000),
              ...(s.isPlayer
                ? {
                    xpGained,
                    coinsGained,
                    ratingBefore: dto.ranked ? ratingBefore : null,
                    ratingChange,
                    moves: dto.stats.moves,
                    previewUsed: dto.stats.previewUsed,
                    ghostUsed: dto.stats.ghostUsed,
                    edgesUsed: dto.stats.edgesUsed,
                  }
                : {}),
            })),
          },
        },
      });
      await tx.user.update({ where: { id: userId }, data: { xp: { increment: xpGained } } });
      await applyCoins(
        tx,
        userId,
        coinsGained,
        'match',
        created.id,
        `${game.name} · ${dto.ranked ? 'dereceli' : 'derecesiz'} · ${placement}. sıra`,
      );
      if (dto.ranked) {
        await tx.userRating.upsert({
          where: { userId_gameType: { userId, gameType: dto.gameType } },
          create: { userId, gameType: dto.gameType, rating: ratingAfter, peakRating: Math.max(START_RATING, ratingAfter) },
          update: { rating: ratingAfter, peakRating: Math.max(current?.peakRating ?? START_RATING, ratingAfter) },
        });
      }
      return created;
    });

    const best = await this.bestTime(userId, dto.gameType, dto.mode);
    const updated = await this.users.publicProfile(userId);
    const tierBefore = tierFor(ratingBefore).tier;
    const tierAfter = tierFor(ratingAfter).tier;
    return {
      matchId: match.id,
      gameType: dto.gameType,
      placement,
      xpGained,
      coinsGained,
      ratingChange,
      ratingAfter,
      tierChanged: dto.ranked && tierBefore !== tierAfter ? { from: tierBefore, to: tierAfter } : null,
      levelUp: levelInfo(user.xp).level !== updated.level ? updated.level : null,
      personalBest: finished && best === me.finishedAt,
      user: updated,
    };
  }

  /** The player's most recent matches, newest first (optionally for one game). */
  async history(userId: number, limit = 15, gameType?: string) {
    const rows = await this.prisma.matchPlayer.findMany({
      where: { userId, ...(gameType ? { match: { gameType } } : {}) },
      orderBy: { matchId: 'desc' },
      take: Math.min(50, Math.max(1, limit)),
      include: { match: true },
    });
    return rows.map((r) => ({
      matchId: r.matchId,
      gameType: r.match.gameType,
      ranked: r.match.ranked,
      mode: r.match.mode,
      pieceCount: r.match.pieceCount,
      picture: r.match.picture,
      playerCount: r.match.playerCount,
      placement: r.placement,
      finishTimeMs: r.finishTimeMs,
      progress: r.progress / 1000,
      xpGained: r.xpGained,
      coinsGained: r.coinsGained,
      ratingChange: r.ratingChange,
      winnerName: r.match.winnerName,
      startedAt: r.match.startedAt ?? r.match.createdAt,
    }));
  }

  /** Full detail of one match. Only its participants may see it. */
  async detail(matchId: number, userId: number) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { players: { orderBy: { placement: 'asc' } } },
    });
    if (!match) throw new NotFoundException('Maç bulunamadı.');
    if (!match.players.some((p) => p.userId === userId)) throw new ForbiddenException('Bu maçın detayını göremezsin.');
    return {
      id: match.id,
      gameType: match.gameType,
      ranked: match.ranked,
      mode: match.mode,
      pieceCount: match.pieceCount,
      seed: match.seed,
      picture: match.picture,
      playerCount: match.playerCount,
      winnerName: match.winnerName,
      durationMs: match.durationMs,
      startedAt: match.startedAt ?? match.createdAt,
      endedAt: match.endedAt ?? match.createdAt,
      players: match.players.map((p) => ({
        placement: p.placement,
        name: p.name || p.botName || '?',
        avatar: p.avatar,
        isBot: p.isBot,
        isMe: p.userId === userId,
        finishTimeMs: p.finishTimeMs,
        progress: p.progress / 1000,
        xpGained: p.xpGained,
        coinsGained: p.coinsGained,
        ratingBefore: p.ratingBefore,
        ratingChange: p.ratingChange,
        moves: p.moves,
        previewUsed: p.previewUsed,
        ghostUsed: p.ghostUsed,
        edgesUsed: p.edgesUsed,
      })),
    };
  }

  async stats(userId: number, gameType?: string) {
    const rows = await this.prisma.matchPlayer.findMany({
      where: { userId, ...(gameType ? { match: { gameType } } : {}) },
      select: {
        placement: true,
        finishTimeMs: true,
        match: { select: { mode: true, ranked: true, startedAt: true, endedAt: true } },
      },
    });
    const bestByMode: Record<number, number> = {};
    let totalPlayMs = 0;
    for (const r of rows) {
      if (r.match.startedAt && r.match.endedAt) totalPlayMs += r.match.endedAt.getTime() - r.match.startedAt.getTime();
      else if (r.finishTimeMs) totalPlayMs += r.finishTimeMs;
      if (r.finishTimeMs === null) continue;
      const m = r.match.mode;
      bestByMode[m] = Math.min(bestByMode[m] ?? Infinity, r.finishTimeMs);
    }
    const ranked = rows.filter((r) => r.match.ranked);
    return {
      played: rows.length,
      wins: rows.filter((r) => r.placement === 1).length,
      podiums: rows.filter((r) => r.placement <= 3).length,
      rankedPlayed: ranked.length,
      rankedWins: ranked.filter((r) => r.placement === 1).length,
      totalPlayMs,
      bestByMode,
    };
  }

  private async bestTime(userId: number, gameType: string, mode: number): Promise<number | null> {
    const best = await this.prisma.matchPlayer.findFirst({
      where: { userId, finishTimeMs: { not: null }, match: { mode, gameType } },
      orderBy: { finishTimeMs: 'asc' },
      select: { finishTimeMs: true },
    });
    return best?.finishTimeMs ?? null;
  }
}
