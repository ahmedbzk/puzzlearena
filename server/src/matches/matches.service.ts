import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt, randomUUID } from 'crypto';
import { flagCheat } from '../common/cheat-flag';
import { createSudoku, deckFaces, isSolvedSudoku } from '../daily-challenge/board-gen';
import { plausibleJoins } from '../daily-challenge/daily-challenge.rules';
import { lockUser } from '../users/lock';
import { PrismaService } from '../prisma/prisma.service';
import { gameById } from '../users/progression';
import { OFFLINE_BOT_LEVELS, OfflineBotLevel, botRewardScale, offlineBotRace } from './bot-race';
import { MatchRecorder, RecordPlayer } from './match-recorder.service';
import { wallClockMs } from './match-time';
import { addFlip, boardCleared, flipState, parseFlips } from './memory-flips';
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
/** The lobby's default: three normal bots. */
const DEFAULT_BOTS: OfflineBotLevel[] = ['normal', 'normal', 'normal'];

function parseBots(raw: string | null): OfflineBotLevel[] {
  const list = (raw ?? '').split(',').filter((l): l is OfflineBotLevel => (OFFLINE_BOT_LEVELS as readonly string[]).includes(l));
  return list.length ? list : DEFAULT_BOTS;
}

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
   * Starts a bot match and hands out a single-use ticket for the result.
   * The server picks the board (seed) and keeps the bots' levels on the ticket: the client
   * plays that board against those bots, and the result is checked against both.
   *
   * Bot matches are practice: they cost no energy and pay no XP or gold (the result is still
   * saved, and it counts toward the unranked matches that unlock ranked).
   */
  async start(userId: number, gameType: string, mode?: number, bots?: OfflineBotLevel[]) {
    const game = gameById(gameType);
    if (!game?.available) throw new BadRequestException('Bu oyun henüz açılmadı.');
    if (mode === undefined || !(game.modes as readonly number[]).includes(mode)) throw new BadRequestException('Bu oyunda böyle bir mod yok.');
    const levels = bots?.length ? bots : DEFAULT_BOTS;
    const seed = randomInt(1, 2 ** 31);
    const ticket = await this.prisma.matchTicket.create({ data: { id: randomUUID(), userId, gameType, rewarded: false, mode, seed, bots: levels.join(',') } });
    return { ticketId: ticket.id, rewarded: ticket.rewarded, seed, bots: levels, user: await this.users.publicProfile(userId) };
  }

  /**
   * Memory: a card turned up. Its face is revealed only now (the client never has the deck),
   * and the flip is logged: the result must be backed by this log.
   */
  async flip(userId: number, ticketId: string, card: number, t: number) {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const ticket = await tx.matchTicket.findFirst({
        where: { id: ticketId, userId, gameType: 'memory', usedAt: null, createdAt: { gte: new Date(Date.now() - TICKET_TTL_MS) } },
      });
      if (!ticket || ticket.seed === null || ticket.mode === null) throw new BadRequestException('Maç bileti bulunamadı.');
      const now = Date.now();
      // The race can't have run longer than the ticket exists.
      if (t > now - ticket.createdAt.getTime() + OVERLAP_SLACK_MS) throw new BadRequestException('Geçersiz süre.');
      const faces = deckFaces(ticket.seed, ticket.mode);
      const log = parseFlips(ticket.flipLog);
      const error = addFlip(faces, log, card, t, now);
      if (error) throw new BadRequestException(error);
      await tx.matchTicket.update({ where: { id: ticketId }, data: { flipLog: JSON.stringify(log) } });
      return { face: faces[card] };
    });
  }

  /**
   * Memory: the whole board, shown face up for 2 s before the countdown. Only before the
   * first card is turned, once per ticket (a second call is refused).
   */
  async preview(userId: number, ticketId: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const ticket = await tx.matchTicket.findFirst({
        where: { id: ticketId, userId, gameType: 'memory', usedAt: null, createdAt: { gte: new Date(Date.now() - TICKET_TTL_MS) } },
      });
      if (!ticket || ticket.seed === null || ticket.mode === null) throw new BadRequestException('Maç bileti bulunamadı.');
      if (ticket.flipLog) throw new BadRequestException('Kartlar zaten gösterildi.');
      // An empty log marks the preview as given.
      await tx.matchTicket.update({ where: { id: ticketId }, data: { flipLog: '[]' } });
      return { faces: deckFaces(ticket.seed, ticket.mode) };
    });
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

  /**
   * Stores a finished bot match. The client reports only its own time and a proof of the
   * solve (memory: the flips the server saw, sudoku: the solved grid, jigsaw: the joins);
   * the board and the bots come from the ticket, and the server replays the bots' race to
   * decide who finished before the player.
   */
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
    // Matches submitted by the client are always against client-side bots, so never ranked:
    // ranked matches are played online and their results are decided by the arena server.
    if (dto.ranked) {
      throw new BadRequestException('Dereceli maçlar sadece online modda, gerçek oyunculara karşı oynanır.');
    }

    if (!dto.ticketId) throw new BadRequestException('Maç bileti bulunamadı.');
    const ticket = await this.prisma.matchTicket.findFirst({ where: { id: dto.ticketId, userId, gameType: dto.gameType } });
    if (!ticket || ticket.seed === null) throw new BadRequestException('Maç bileti bulunamadı.');
    // Started small, reported big: not the match that was started.
    if (ticket.mode !== null && ticket.mode !== dto.mode) throw new BadRequestException('Maç bileti bu moda ait değil.');
    const seed = ticket.seed;

    const reported = dto.timeMs ?? dto.standings?.find((s) => s.isPlayer)?.finishedAt ?? null;
    if (reported === null || reported === undefined) throw new BadRequestException('Geçersiz süre.');
    const timeMs = Math.round(reported);
    if (timeMs < dto.pieceCount * (MIN_MS_PER_PIECE[dto.gameType] ?? 650)) throw new BadRequestException('Geçersiz süre.');
    // The race can't have taken longer than the ticket exists (penalty seconds aren't real time).
    const realMs = wallClockMs(dto.gameType, timeMs, dto.stats.mistakes);
    if (Date.now() - ticket.createdAt.getTime() < realMs - OVERLAP_SLACK_MS) throw new BadRequestException('Geçersiz süre.');

    // Proof that this board was really solved.
    let moves = dto.stats.moves;
    if (dto.gameType === 'memory') {
      const faces = deckFaces(seed, dto.mode);
      const log = parseFlips(ticket.flipLog);
      if (!boardCleared(faces, log)) {
        flagCheat(this.prisma, userId, 'match_proof', 'memory flips ' + log.length);
        throw new BadRequestException('Çözüm doğrulanamadı.');
      }
      // The reported time can't be shorter than the flips the server saw.
      if (timeMs < log[log.length - 1].t) throw new BadRequestException('Geçersiz süre.');
      moves = flipState(faces, log).turns;
    } else if (dto.gameType === 'sudoku') {
      if (!isSolvedSudoku(createSudoku(seed, dto.mode).puzzle, dto.grid)) {
        flagCheat(this.prisma, userId, 'match_proof', 'sudoku grid');
        throw new BadRequestException('Çözüm doğrulanamadı.');
      }
    } else if (!plausibleJoins(dto.joins, dto.pieceCount, timeMs)) {
      flagCheat(this.prisma, userId, 'match_proof', 'jigsaw joins ' + (dto.joins?.length ?? 0));
      throw new BadRequestException('Çözüm doğrulanamadı.');
    }

    // A player can't be in two matches at once: this race must fit after the previous one ended.
    const last = await this.prisma.match.findFirst({
      where: { players: { some: { userId } } },
      orderBy: { id: 'desc' },
      select: { endedAt: true, createdAt: true },
    });
    const lastEnd = (last?.endedAt ?? last?.createdAt)?.getTime();
    if (lastEnd !== undefined && Date.now() - lastEnd < realMs - OVERLAP_SLACK_MS) {
      throw new BadRequestException('Bu maç önceki maçınla aynı anda oynanmış olamaz.');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı.');

    // The bots' race, replayed up to the moment the player finished.
    const levels = parseBots(ticket.bots);
    const steps = dto.gameType === 'jigsaw' ? dto.pieceCount - 1 : dto.gameType === 'sudoku' ? dto.mode : dto.mode / 2;
    const race = offlineBotRace(dto.gameType, seed, steps, dto.mode, levels);
    race.update(timeMs);
    const bots = race.racers;
    const ahead = bots.filter((b) => b.finishedAt !== null && b.finishedAt < timeMs).sort((a, b) => a.finishedAt! - b.finishedAt!);
    const behind = bots.filter((b) => !ahead.includes(b)).sort((a, b) => b.progress - a.progress);
    const players: RecordPlayer[] = [
      ...ahead.map((b) => ({ userId: null, name: b.name, avatar: b.avatar, finishTimeMs: Math.round(b.finishedAt!), progress: 1 })),
      { userId, name: user.username, avatar: user.avatar, finishTimeMs: timeMs, progress: 1, stats: { ...dto.stats, moves } },
      ...behind.map((b) => ({ userId: null, name: b.name, avatar: b.avatar, finishTimeMs: null, progress: Math.min(1, b.progress) })),
    ];

    const now = new Date();
    const rewarded = await this.redeem(userId, dto.gameType, dto.ticketId);
    const me = players.find((p) => p.userId === userId)!;
    me.rewarded = rewarded;
    const { matchId, outcomes } = await this.recorder.record({
      gameType: dto.gameType,
      kind: 'bots',
      ranked: false,
      variant: dto.variant ?? 'classic',
      mode: dto.mode,
      pieceCount: dto.pieceCount,
      seed,
      picture: dto.picture,
      startedAt: new Date(now.getTime() - timeMs),
      endedAt: now,
      players,
      rewardScale: botRewardScale(levels),
    });
    const outcome = outcomes.get(userId)!;
    return {
      matchId,
      gameType: dto.gameType,
      ...outcome,
      standings: players.map((p) => ({
        name: p.name,
        avatar: p.avatar,
        isPlayer: p.userId === userId,
        finishedAt: p.finishTimeMs,
        progress: p.progress,
      })),
      user: await this.users.publicProfile(userId),
    };
  }

  /** Uses the ticket of this match (once). A used or expired ticket makes the match practice. */
  private async redeem(userId: number, gameType: string, ticketId: string): Promise<boolean> {
    const used = await this.prisma.matchTicket.updateMany({
      where: { id: ticketId, userId, gameType, usedAt: null, createdAt: { gte: new Date(Date.now() - TICKET_TTL_MS) } },
      data: { usedAt: new Date() },
    });
    if (used.count === 0) return false;
    const t = await this.prisma.matchTicket.findUnique({ where: { id: ticketId }, select: { rewarded: true } });
    return !!t?.rewarded;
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
        team: p.team,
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

  /**
   * Profile / game screen numbers. Counted the same way as the achievements: practice
   * matches (no energy, no reward) don't count, a win needs a rival and a podium can't be
   * last place (in a 2-player match only the winner is on it).
   */
  async stats(userId: number, gameType?: string) {
    const rows = await this.prisma.matchPlayer.findMany({
      where: { userId, practice: false, ...(gameType ? { match: { gameType } } : {}) },
      select: {
        placement: true,
        finishTimeMs: true,
        match: { select: { gameType: true, mode: true, ranked: true, kind: true, playerCount: true, startedAt: true, endedAt: true } },
      },
    });
    // Per game: keyed by mode; across all games by "game:mode" (24 pieces ≠ 24 cards).
    const bestByMode: Record<string, number> = {};
    let totalPlayMs = 0;
    for (const r of rows) {
      // A finished race lasted its finish time; otherwise as long as the match ran.
      if (r.finishTimeMs !== null) totalPlayMs += r.finishTimeMs;
      else if (r.match.startedAt && r.match.endedAt) totalPlayMs += Math.max(0, r.match.endedAt.getTime() - r.match.startedAt.getTime());
      // Rush/royale times cover several puzzles, so they're not a best time for one size.
      if (r.finishTimeMs === null || r.match.kind === 'rush' || r.match.kind === 'royale') continue;
      const key = gameType ? String(r.match.mode) : `${r.match.gameType}:${r.match.mode}`;
      bestByMode[key] = Math.min(bestByMode[key] ?? Infinity, r.finishTimeMs);
    }
    const won = (r: (typeof rows)[number]) => r.placement === 1 && r.match.playerCount > 1;
    const ranked = rows.filter((r) => r.match.ranked);
    return {
      played: rows.length,
      wins: rows.filter(won).length,
      podiums: rows.filter((r) => r.placement <= 3 && r.placement < r.match.playerCount).length,
      rankedPlayed: ranked.length,
      rankedWins: ranked.filter(won).length,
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
