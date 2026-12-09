import { Throttle } from '@nestjs/throttler';
import { BadRequestException, Controller, Get, Injectable, Module, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { TOURNAMENT_ENABLED } from './tournament-rules';
import { LIMIT } from '../common/throttle';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { UsersService } from '../users/users.service';
import { LIVE } from '../live/live-config';
import { placementPoints, tournamentWindow } from './tournament-rules';

const FINAL_CACHE_MS = 10 * 60_000;

interface Standing {
  userId: number;
  username: string;
  avatar: string;
  points: number;
  wins: number;
  matches: number;
}

/**
 * Saturday royale tournament: every online royale played on Saturday (Turkey time) with
 * at least one other real player scores points by place. Top 3 win gems, everyone who
 * scored gets gold; the rewards are collected from Sunday on.
 */
@Injectable()
export class TournamentService {
  /** Final boards of past Saturdays, cached for a few minutes (they no longer change). */
  private finals = new Map<string, { at: number; board: Standing[] }>();

  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  private async standings(start: Date, end: Date): Promise<Standing[]> {
    const rows = await this.prisma.$queryRaw<{ userId: number; placement: number }[]>`
      SELECT p.user_id AS userId, p.placement
      FROM match_players p JOIN matches m ON m.id = p.match_id
      WHERE m.kind = 'royale' AND m.created_at >= ${start} AND m.created_at < ${end}
        AND p.user_id IS NOT NULL
        AND (SELECT COUNT(*) FROM match_players x WHERE x.match_id = m.id AND x.user_id IS NOT NULL) > 1`;
    const by = new Map<number, { points: number; wins: number; matches: number }>();
    for (const r of rows) {
      const s = by.get(r.userId) ?? { points: 0, wins: 0, matches: 0 };
      s.points += placementPoints(r.placement);
      if (r.placement === 1) s.wins++;
      s.matches++;
      by.set(r.userId, s);
    }
    if (!by.size) return [];
    const users = await this.prisma.user.findMany({ where: { id: { in: [...by.keys()] } }, select: { id: true, username: true, avatar: true } });
    return users
      .map((u) => ({ userId: u.id, username: u.username, avatar: u.avatar, ...by.get(u.id)! }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.matches - b.matches || a.userId - b.userId);
  }

  private async finalBoard(day: string, start: Date, end: Date): Promise<Standing[]> {
    const cached = this.finals.get(day);
    if (cached && Date.now() - cached.at < FINAL_CACHE_MS) return cached.board;
    const board = await this.standings(start, end);
    if (this.finals.size > 20) this.finals.clear();
    this.finals.set(day, { at: Date.now(), board });
    return board;
  }

  private reward(rank: number): { coins: number; gems: number } {
    const gems = LIVE.economy.tournamentGems[rank - 1] ?? 0;
    return { coins: LIVE.economy.tournamentCoins, gems };
  }

  async view(userId: number, now = new Date()) {
    const w = tournamentWindow(now);
    const board = w.live ? await this.standings(w.startsAt, w.endsAt) : [];
    const lastBoard = await this.finalBoard(w.last, w.lastStart, w.lastEnd);
    const meAt = board.findIndex((s) => s.userId === userId);
    const lastAt = lastBoard.findIndex((s) => s.userId === userId);
    const claim = lastAt >= 0 ? await this.prisma.tournamentClaim.findUnique({ where: { userId_day: { userId, day: w.last } } }) : null;
    return {
      day: w.day,
      live: w.live,
      startsAt: w.startsAt.getTime(),
      endsAt: w.endsAt.getTime(),
      prizes: { gems: LIVE.economy.tournamentGems, coins: LIVE.economy.tournamentCoins },
      board: board.slice(0, 20).map((s, i) => ({ ...s, rank: i + 1 })),
      me: meAt >= 0 ? { ...board[meAt], rank: meAt + 1 } : null,
      last: {
        day: w.last,
        top: lastBoard.slice(0, 3).map((s, i) => ({ ...s, rank: i + 1 })),
        me: lastAt >= 0 ? { ...lastBoard[lastAt], rank: lastAt + 1, reward: this.reward(lastAt + 1), claimed: !!claim } : null,
      },
    };
  }

  async claim(userId: number, now = new Date()) {
    const w = tournamentWindow(now);
    const board = await this.finalBoard(w.last, w.lastStart, w.lastEnd);
    const at = board.findIndex((s) => s.userId === userId);
    if (at < 0) throw new BadRequestException('Geçen turnuvada puanın yok.');
    const rank = at + 1;
    const { coins, gems } = this.reward(rank);
    const note = `Cumartesi turnuvası ${w.last} · ${rank}.`;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.tournamentClaim.create({ data: { userId, day: w.last, rank, points: board[at].points, coins, gems } });
        if (coins > 0) await applyCoins(tx, userId, coins, 'tournament', w.last, note);
        if (gems > 0) await applyGems(tx, userId, gems, 'tournament', w.last, note);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new BadRequestException('Bu turnuvanın ödülünü zaten aldın.');
      throw e;
    }
    return { rank, coins, gems, user: await this.users.publicProfile(userId) };
  }
}

@Controller('tournament')
@UseGuards(AuthGuard)
export class TournamentController {
  constructor(private svc: TournamentService) {}

  @Get()
  view(@CurrentUser() user: AuthUser) {
    if (!TOURNAMENT_ENABLED) throw new NotFoundException('Turnuva şu an kapalı.');
    return this.svc.view(user.id);
  }

  @Throttle(LIMIT.claim)
  @Post('claim')
  claim(@CurrentUser() user: AuthUser) {
    if (!TOURNAMENT_ENABLED) throw new NotFoundException('Turnuva şu an kapalı.');
    return this.svc.claim(user.id);
  }
}

@Module({ controllers: [TournamentController], providers: [TournamentService] })
export class TournamentModule {}
