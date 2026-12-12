import { LIVE, boostPct } from '../live/live-config';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { addSeasonXp } from '../seasons/season-xp';
import { addClanPoints } from '../clans/clan-points';
import { applyCoins } from '../users/coin-ledger';
import { takeEnergy } from '../users/energy-store';
import {
  START_RATING,
  coinsForResult,
  gameById,
  levelInfo,
  ratingChangeFor,
  tierFor,
  xpForResult,
} from '../users/progression';
import { UsersService } from '../users/users.service';

export type MatchKind = 'bots' | 'quick' | 'ranked' | 'duel' | 'royale' | 'private' | 'daily' | 'rush' | 'teams';
export type Variant = 'classic' | 'rotate';

export interface RecordPlayer {
  /** Pieces this player actually played (royale rounds reached, own rush pieces); default: the match value. */
  rewardPieces?: number;
  /** null for a bot. */
  userId: number | null;
  name: string;
  avatar: string;
  /** ms since start, null when the player didn't finish. */
  finishTimeMs: number | null;
  /** 0 … 1 */
  progress: number;
  stats?: { moves: number; previewUsed: boolean; ghostUsed: boolean; edgesUsed: boolean };
  /** Decided when the match started (energy was spent then). Undefined: spend now. */
  rewarded?: boolean;
  /** Team match: the team's place (shared by both players) and the team (0 or 1). */
  placement?: number;
  team?: number | null;
}

export interface RecordInput {
  gameType: string;
  kind: MatchKind;
  ranked: boolean;
  variant: Variant;
  mode: number;
  pieceCount: number;
  seed: number;
  picture: string;
  roomCode?: string | null;
  startedAt: Date;
  endedAt: Date;
  /** Final order, best first. */
  players: RecordPlayer[];
  /** Puzzle size used for XP/coins (rush/royale: everything solved). Defaults to pieceCount. */
  rewardPieces?: number;
  /** XP/gold multiplier (bot matches: how strong the chosen bots were). Default 1. */
  rewardScale?: number;
}

export interface PlayerOutcome {
  userId: number;
  placement: number;
  xpGained: number;
  coinsGained: number;
  ratingChange: number | null;
  ratingAfter: number;
  tierChanged: { from: string; to: string } | null;
  levelUp: number | null;
  personalBest: boolean;
  /** No energy was left: the match counted but paid no XP or gold. */
  practice: boolean;
}

type Row = Omit<PlayerOutcome, 'levelUp' | 'personalBest'> & { xpBefore: number };

const KIND_LABEL: Record<MatchKind, string> = {
  bots: 'botlara karşı',
  quick: 'hızlı maç',
  ranked: 'dereceli',
  duel: 'düello',
  royale: 'eleme',
  private: 'özel oda',
  daily: 'günün bulmacası',
  rush: 'hız modu',
  teams: 'takım maçı',
};

/**
 * Writes a finished match and pays every registered player in it (XP, coins,
 * season XP, ranked rating) in one transaction. Used by the bot-match REST
 * endpoint and by the realtime arena, which decides results on the server.
 */
@Injectable()
export class MatchRecorder {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  async record(input: RecordInput): Promise<{ matchId: number; outcomes: Map<number, PlayerOutcome> }> {
    const game = gameById(input.gameType);
    const gameName = game?.name ?? input.gameType;
    const humans = input.players.filter((p) => p.userId !== null);
    const rewardPieces = input.rewardPieces ?? input.pieceCount;
    const winner = input.players[0];

    const { matchId, rows } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.match.create({
        data: {
          gameType: input.gameType,
          kind: input.kind,
          ranked: input.ranked,
          variant: input.variant,
          roomCode: input.roomCode ?? null,
          mode: input.mode,
          pieceCount: input.pieceCount,
          seed: input.seed >>> 0,
          picture: input.picture,
          playerCount: input.players.length,
          winnerName: winner?.name ?? null,
          winnerUserId: winner?.userId ?? null,
          durationMs: winner?.finishTimeMs ?? null,
          startedAt: input.startedAt,
          endedAt: input.endedAt,
        },
      });

      const rows: Row[] = [];
      for (let i = 0; i < input.players.length; i++) {
        const p = input.players[i];
        // Team matches: both players of a team share its place (the winners are both 1st).
        const placement = p.placement ?? i + 1;
        const finished = p.finishTimeMs !== null;
        if (p.userId === null) {
          await tx.matchPlayer.create({
            data: {
              matchId: created.id,
              isBot: true,
              name: p.name,
              avatar: p.avatar,
              placement,
              team: p.team ?? null,
              finishTimeMs: p.finishTimeMs,
              progress: Math.round(p.progress * 1000),
            },
          });
          continue;
        }

        const userId = p.userId;
        const humanPlacement = humans.indexOf(p) + 1;
        // Every rewarded match costs one energy, normally spent when it started (so leaving
        // early still costs it); with none left it is practice (no XP, no gold).
        const rewarded = p.rewarded ?? (await takeEnergy(tx, userId, input.endedAt));
        const practice = !rewarded;
        // Panel percentages (LIVE.economy) and a running boost campaign scale the formula.
        // Boost campaigns pay only for server-decided matches: bot results come from the client.
        const boost = (input.kind === 'bots' ? 100 : boostPct(input.endedAt.getTime())) * (input.rewardScale ?? 1);
        // Not finished: pay only for the part solved (leaving at the start earns nothing).
        // Royale knock-outs did finish rounds, so they keep the normal rate.
        const effort = finished || input.kind === 'royale' ? 1 : Math.max(0, Math.min(1, p.progress));
        const xpGained = practice ? 0 : Math.round((xpForResult(p.rewardPieces ?? rewardPieces, placement, finished, input.ranked) * effort * LIVE.economy.matchXpPct * boost) / 10_000);
        const coinsRaw = (coinsForResult(p.rewardPieces ?? rewardPieces, placement, finished, input.ranked) * effort * LIVE.economy.matchCoinPct * boost) / 10_000;
        // At least 1 gold for a finished match, nothing when the panel sets match gold to 0%.
        const coinsGained = practice || coinsRaw <= 0 ? 0 : Math.max(finished ? 1 : 0, Math.round(coinsRaw));

        const current = await tx.userRating.findUnique({ where: { userId_gameType: { userId, gameType: input.gameType } } });
        const ratingBefore = current?.rating ?? START_RATING;
        // Ranked counts only real players: placement among humans.
        const ratingChange = input.ranked ? ratingChangeFor(humanPlacement, humans.length, input.pieceCount) : null;
        const ratingAfter = Math.max(0, ratingBefore + (ratingChange ?? 0));

        await tx.matchPlayer.create({
          data: {
            matchId: created.id,
            userId,
            isBot: false,
            name: p.name,
            avatar: p.avatar,
            placement,
            team: p.team ?? null,
            finishTimeMs: p.finishTimeMs,
            progress: Math.round(p.progress * 1000),
            xpGained,
            coinsGained,
            ratingBefore: input.ranked ? ratingBefore : null,
            ratingChange,
            moves: p.stats?.moves ?? null,
            previewUsed: p.stats?.previewUsed ?? null,
            ghostUsed: p.stats?.ghostUsed ?? null,
            edgesUsed: p.stats?.edgesUsed ?? null,
            practice,
          },
        });
        const { xp: xpAfter } = await tx.user.update({
          where: { id: userId },
          data: { xp: { increment: xpGained } },
          select: { xp: true },
        });
        await addSeasonXp(tx, userId, xpGained);
        await addClanPoints(tx, userId, xpGained);
        if (coinsGained > 0) await applyCoins(
          tx,
          userId,
          coinsGained,
          'match',
          created.id,
          `${gameName} · ${KIND_LABEL[input.kind]} · ${placement}. sıra`,
        );
        if (input.ranked) {
          await tx.userRating.upsert({
            where: { userId_gameType: { userId, gameType: input.gameType } },
            create: { userId, gameType: input.gameType, rating: ratingAfter, peakRating: Math.max(START_RATING, ratingAfter) },
            update: { rating: ratingAfter, peakRating: Math.max(current?.peakRating ?? START_RATING, ratingAfter) },
          });
        }
        const tierBefore = tierFor(ratingBefore).tier;
        const tierAfter = tierFor(ratingAfter).tier;
        rows.push({
          userId,
          placement,
          xpGained,
          coinsGained,
          ratingChange,
          ratingAfter,
          tierChanged: input.ranked && tierBefore !== tierAfter ? { from: tierBefore, to: tierAfter } : null,
          xpBefore: xpAfter - xpGained,
          practice,
        });
      }
      return { matchId: created.id, rows };
    });

    const outcomes = new Map<number, PlayerOutcome>();
    for (const r of rows) {
      const before = levelInfo(r.xpBefore).level;
      const after = levelInfo(r.xpBefore + r.xpGained).level;
      const finishTime = input.players.find((p) => p.userId === r.userId)?.finishTimeMs ?? null;
      const best = finishTime === null ? null : await this.bestTime(r.userId, input.gameType, input.mode);
      outcomes.set(r.userId, {
        userId: r.userId,
        placement: r.placement,
        xpGained: r.xpGained,
        coinsGained: r.coinsGained,
        ratingChange: r.ratingChange,
        ratingAfter: r.ratingAfter,
        tierChanged: r.tierChanged,
        levelUp: after > before ? after : null,
        personalBest: !r.practice && finishTime !== null && best === finishTime && input.kind !== 'rush' && input.kind !== 'royale',
        practice: r.practice,
      });
    }
    return { matchId, outcomes };
  }

  /** Profile right after the match (for the result screen). */
  profile(userId: number) {
    return this.users.publicProfile(userId);
  }

  /** Fastest finish in a mode, ignoring rush/royale (their times aren't one puzzle). */
  private async bestTime(userId: number, gameType: string, mode: number): Promise<number | null> {
    const best = await this.prisma.matchPlayer.findFirst({
      where: { userId, practice: false, finishTimeMs: { not: null }, match: { mode, gameType, kind: { notIn: ['rush', 'royale'] } } },
      orderBy: { finishTimeMs: 'asc' },
      select: { finishTimeMs: true },
    });
    return best?.finishTimeMs ?? null;
  }
}
