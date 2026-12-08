import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { takeEnergy } from '../users/energy-store';
import { lockUser } from '../users/lock';
import { PrismaService } from '../prisma/prisma.service';
import { UNRANKED_REQUIRED, gameById } from '../users/progression';
import { MatchRecorder } from './match-recorder.service';
import { UsersService } from '../users/users.service';
import { SubmitMatchDto } from './matches.dto';

/** A started match's ticket is valid this long (the longest puzzles take a while). */
const TICKET_TTL_MS = 6 * 60 * 60 * 1000;
/**
 * Faster than this per piece (jigsaw), empty cell (sudoku) or card (memory) is not humanly
 * possible, so the result is refused. Kept below the fastest client bots (Usta).
 */
const MIN_MS_PER_PIECE: Record<string, number> = { jigsaw: 650, sudoku: 650, memory: 300 };
/** Jigsaw builds the nearest grid to the requested count (e.g. 100 → 99), so allow some drift. */
const PIECE_COUNT_TOLERANCE = 0.2;
/** Clock jitter allowed when checking that two matches of one player don't overlap in time. */
const OVERLAP_SLACK_MS = 2000;

@Injectable()
export class MatchesService {
  /** One submit at a time per player, so the overlap check can't be raced. */
  private readonly submitLocks = new Map<number, Promise<unknown>>();

  constructor(
    private prisma: PrismaService,
    private users: UsersService,
    private recorder: MatchRecorder,
  ) {}

  /**
   * Stores a finished race reported by the client.
   *
   * NOTE: while rivals are client-side bots the client is trusted for the
   * result. Once the realtime server runs matches it will write results itself.
   * Until then the checks below keep forged results within what a real match
   * could produce (valid mode/size, plausible times, no overlapping matches).
   */
  /**
   * Starts a bot match: takes one energy and hands out a single-use ticket for the result.
   * The warm-up matches of a game (the UNRANKED_REQUIRED unranked ones that unlock ranked)
   * cost no energy and still pay XP and gold. Open tickets count too, so starting several
   * matches at once can't make more than that many free.
   */
  async start(userId: number, gameType: string, mode?: number) {
    const game = gameById(gameType);
    if (!game?.available) throw new BadRequestException('Bu oyun henüz açılmadı.');
    const ticket = await this.prisma.$transaction(async (tx) => {
      // One start at a time per player: otherwise parallel starts all see the same energy and warm-up count.
      await lockUser(tx, userId);
      const now = new Date();
      const [played, open] = await Promise.all([
        tx.matchPlayer.count({ where: { userId, match: { gameType, ranked: false } } }),
        tx.matchTicket.count({ where: { userId, gameType, usedAt: null, createdAt: { gte: new Date(now.getTime() - TICKET_TTL_MS) } } }),
      ]);
      const warmUp = played + open < UNRANKED_REQUIRED;
      const rewarded = warmUp || (await takeEnergy(tx, userId, now));
      return tx.matchTicket.create({ data: { id: randomUUID(), userId, gameType, rewarded, mode: mode ?? null } });
    });
    return { ticketId: ticket.id, rewarded: ticket.rewarded, user: await this.users.publicProfile(userId) };
  }

  /**
   * Uses the ticket of this match (once). A used or expired ticket makes the match practice.
   * The ticket must be at least as old as the race the client reports, so a result can't
   * claim more time than really passed since the match started.
   */
  private async redeem(userId: number, gameType: string, ticketId: string, raceMs: number, mode: number): Promise<boolean> {
    const t0 = await this.prisma.matchTicket.findFirst({ where: { id: ticketId, userId, gameType }, select: { createdAt: true, mode: true } });
    if (!t0) throw new BadRequestException('Maç bileti bulunamadı.');
    // Started small, reported big: not the match that was started.
    if (t0.mode !== null && t0.mode !== mode) throw new BadRequestException('Maç bileti bu moda ait değil.');
    if (Date.now() - t0.createdAt.getTime() < raceMs - OVERLAP_SLACK_MS) throw new BadRequestException('Geçersiz süre.');
    const used = await this.prisma.matchTicket.updateMany({
      where: { id: ticketId, userId, gameType, usedAt: null, createdAt: { gte: new Date(Date.now() - TICKET_TTL_MS) } },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) return false;
    const t = await this.prisma.matchTicket.findUnique({ where: { id: ticketId }, select: { rewarded: true } });
    return !!t?.rewarded;
  }

  submit(userId: number, dto: SubmitMatchDto) {
    const previous = this.submitLocks.get(userId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => this.submitNow(userId, dto));
    this.submitLocks.set(userId, run);
    run
      .finally(() => {
        if (this.submitLocks.get(userId) === run) this.submitLocks.delete(userId);
      })
      .catch(() => undefined);
    return run;
  }

  private async submitNow(userId: number, dto: SubmitMatchDto) {
    const game = gameById(dto.gameType);
    if (!game?.available) throw new BadRequestException('Bu oyun henüz açılmadı.');

    if (!(game.modes as readonly number[]).includes(dto.mode)) {
      throw new BadRequestException('Bu oyunda böyle bir mod yok.');
    }
    const sizeOk =
      dto.gameType === 'memory' || dto.gameType === 'sudoku'
        ? dto.pieceCount === dto.mode
        : Math.abs(dto.pieceCount - dto.mode) <= dto.mode * PIECE_COUNT_TOLERANCE;
    if (!sizeOk) throw new BadRequestException('Parça sayısı seçilen modla uyuşmuyor.');

    const players = dto.standings.filter((s) => s.isPlayer);
    if (players.length !== 1) throw new BadRequestException('Sonuçta tam olarak bir oyuncu olmalı.');
    const me = players[0];
    const finished = me.finishedAt !== null && me.finishedAt !== undefined;

    // Standings must be in race order: finishers by time, then the rest by progress.
    if (!dto.ticketId) throw new BadRequestException('Maç bileti bulunamadı.');
    const minFinishMs = dto.pieceCount * (MIN_MS_PER_PIECE[dto.gameType] ?? 650);
    for (let i = 0; i < dto.standings.length; i++) {
      const s = dto.standings[i];
      const done = s.finishedAt ?? null;
      if (done !== null && done < minFinishMs) throw new BadRequestException('Geçersiz süre.');
      if (i === 0) continue;
      const prev = dto.standings[i - 1];
      const prevDone = prev.finishedAt ?? null;
      const ordered = prevDone !== null ? done === null || prevDone <= done : done === null && prev.progress >= s.progress;
      if (!ordered) throw new BadRequestException('Sıralama geçersiz.');
    }

    // A player can't be in two matches at once: this race must fit after the previous one ended.
    const raceMs = finished
      ? me.finishedAt!
      : Math.max(minFinishMs, ...dto.standings.map((s) => s.finishedAt ?? 0));
    const last = await this.prisma.match.findFirst({
      where: { players: { some: { userId } } },
      orderBy: { id: 'desc' },
      select: { endedAt: true, createdAt: true },
    });
    const lastEnd = (last?.endedAt ?? last?.createdAt)?.getTime();
    if (lastEnd !== undefined && Date.now() - lastEnd < raceMs - OVERLAP_SLACK_MS) {
      throw new BadRequestException('Bu maç önceki maçınla aynı anda oynanmış olamaz.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');

    // Matches submitted by the client are always against client-side bots, so never ranked:
    // ranked matches are played online and their results are decided by the arena server.
    if (dto.ranked) {
      throw new BadRequestException('Dereceli maçlar sadece online modda, gerçek oyunculara karşı oynanır.');
    }

    const now = new Date();
    const startedAt = new Date(dto.startedAt);
    // Clamp an obviously wrong client clock to something sensible.
    const safeStart = Math.abs(now.getTime() - startedAt.getTime()) > 6 * 3600_000 ? now : startedAt;

    const rewarded = await this.redeem(userId, dto.gameType, dto.ticketId, raceMs, dto.mode);
    const { matchId, outcomes } = await this.recorder.record({
      gameType: dto.gameType,
      kind: 'bots',
      ranked: false,
      variant: dto.variant ?? 'classic',
      mode: dto.mode,
      pieceCount: dto.pieceCount,
      seed: dto.seed,
      picture: dto.picture,
      startedAt: safeStart,
      endedAt: now,
      players: dto.standings.map((s) => ({
        userId: s.isPlayer ? userId : null,
        name: s.isPlayer ? user.username : s.name,
        avatar: s.isPlayer ? user.avatar : (s.avatar ?? ''),
        finishTimeMs: s.finishedAt ?? null,
        progress: s.progress,
        stats: s.isPlayer ? dto.stats : undefined,
        rewarded: s.isPlayer ? rewarded : undefined,
      })),
    });
    const outcome = outcomes.get(userId)!;
    return {
      matchId,
      gameType: dto.gameType,
      ...outcome,
      personalBest: finished && outcome.personalBest,
      user: await this.users.publicProfile(userId),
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
      kind: r.match.kind,
      variant: r.match.variant,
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
      include: { players: { orderBy: { placement: 'asc' } }, replays: { select: { userId: true } } },
    });
    if (!match) throw new NotFoundException('Maç bulunamadı.');
    if (!match.players.some((p) => p.userId === userId)) throw new ForbiddenException('Bu maçın detayını göremezsin.');
    return {
      id: match.id,
      gameType: match.gameType,
      ranked: match.ranked,
      kind: match.kind,
      variant: match.variant,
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
        userId: p.userId,
        hasReplay: p.userId !== null && match.replays.some((r) => r.userId === p.userId),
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
        match: { select: { mode: true, ranked: true, kind: true, startedAt: true, endedAt: true } },
      },
    });
    const bestByMode: Record<number, number> = {};
    let totalPlayMs = 0;
    for (const r of rows) {
      if (r.match.startedAt && r.match.endedAt) totalPlayMs += r.match.endedAt.getTime() - r.match.startedAt.getTime();
      else if (r.finishTimeMs) totalPlayMs += r.finishTimeMs;
      // Rush/royale times cover several puzzles, so they're not a best time for one size.
      if (r.finishTimeMs === null || r.match.kind === 'rush' || r.match.kind === 'royale') continue;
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

  // ------------------------------------------------------------ replays

  /** Stores the player's own moves for a match they played (once). */
  async saveReplay(userId: number, matchId: number, durationMs: number, data: string) {
    const player = await this.prisma.matchPlayer.findFirst({ where: { matchId, userId }, select: { id: true } });
    if (!player) throw new ForbiddenException('Sadece oynadığın maçın tekrarını kaydedebilirsin.');
    await this.prisma.matchReplay.upsert({
      where: { matchId_userId: { matchId, userId } },
      create: { matchId, userId, durationMs, data },
      update: {},
    });
    return { ok: true };
  }

  /** A participant's replay; any player of that match may watch it. */
  async replay(viewerId: number, matchId: number, ownerId: number) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: { players: { select: { userId: true, name: true, avatar: true, placement: true, finishTimeMs: true } } },
    });
    if (!match) throw new NotFoundException('Maç bulunamadı.');
    if (!match.players.some((p) => p.userId === viewerId)) throw new ForbiddenException('Bu maçın tekrarını göremezsin.');
    const row = await this.prisma.matchReplay.findUnique({ where: { matchId_userId: { matchId, userId: ownerId } } });
    if (!row) throw new NotFoundException('Bu oyuncunun tekrarı yok.');
    const owner = match.players.find((p) => p.userId === ownerId);
    return {
      matchId,
      gameType: match.gameType,
      kind: match.kind,
      variant: match.variant,
      mode: match.mode,
      seed: match.seed,
      picture: match.picture,
      player: owner ? { name: owner.name, avatar: owner.avatar, placement: owner.placement, finishTimeMs: owner.finishTimeMs } : null,
      durationMs: row.durationMs,
      data: row.data,
    };
  }
}
