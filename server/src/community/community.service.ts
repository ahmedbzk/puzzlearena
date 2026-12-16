import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { LIVE, LocalText } from '../live/live-config';
import { isUniqueViolation, isWriteConflict } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { addEnergy, settleEnergy } from '../users/energy';
import { applyGems } from '../users/gem-ledger';
import { lockUser } from '../users/lock';
import { levelInfo, tierFor, xpForLevel } from '../users/progression';
import { UsersService } from '../users/users.service';
import { ACHIEVEMENTS, AchMetric, achievementById, reachedTiers, tierReward } from './achievements';
import { blockedBetween } from './social-rules';

export const REPORT_REASONS = ['cheat', 'abuse', 'name', 'other'] as const;
const ONLINE_KINDS = ['quick', 'ranked', 'duel', 'royale', 'private'];
/** One player can file this many reports a day (stops spam against someone). */
const REPORTS_PER_DAY = 20;
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const parseText = (s: string): LocalText => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' ? v : { tr: String(s) };
  } catch {
    return { tr: s };
  }
};

/**
 * Player-to-player and "keep coming back" features: player card, block, report,
 * mail (Posta kutusu), invite rewards and achievements.
 */
@Injectable()
export class CommunityService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  // ------------------------------------------------------------ player card

  /** What another player sees when they tap someone: no balances, no private data. */
  async card(viewerId: number, targetId: number) {
    const u = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, username: true, avatar: true, xp: true, frameItemId: true, createdAt: true, lastSeenAt: true, bannedAt: true, showcase: true },
    });
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı.');
    const showcase = await this.showcaseOf(targetId, u.showcase);
    // No match / win counts: players asked for them to stay private.
    const [ratings, frame, friendship, block, clanRow] = await Promise.all([
      this.prisma.userRating.findMany({ where: { userId: targetId }, select: { gameType: true, rating: true } }),
      u.frameItemId ? this.prisma.item.findUnique({ where: { id: u.frameItemId }, select: { value: true } }) : null,
      this.prisma.friendship.findFirst({
        where: { OR: [{ userId: viewerId, friendId: targetId }, { userId: targetId, friendId: viewerId }] },
      }),
      this.prisma.userBlock.findUnique({ where: { userId_blockedId: { userId: viewerId, blockedId: targetId } } }),
      this.prisma.clanMember.findUnique({ where: { userId: targetId }, select: { role: true, clan: { select: { id: true, name: true, tag: true, badge: true, color: true } } } }),
    ]);
    const friend = !friendship
      ? 'none'
      : friendship.status === 'accepted'
        ? 'friends'
        : friendship.userId === viewerId
          ? 'sent'
          : 'received';
    return {
      id: u.id,
      username: u.username,
      avatar: u.avatar,
      frame: frame?.value ?? null,
      level: levelInfo(u.xp).level,
      since: u.createdAt.getTime(),
      online: !!u.lastSeenAt && Date.now() - u.lastSeenAt.getTime() < 2 * 60_000,
      ratings: ratings.map((r) => ({ game: r.gameType, rating: r.rating, tier: tierFor(r.rating).tier })),
      me: viewerId === targetId,
      friend,
      friendRequestId: friendship?.id ?? null,
      blocked: !!block,
      banned: !!u.bannedAt,
      showcase,
      clan: clanRow ? { ...clanRow.clan, role: clanRow.role } : null,
    };
  }

  /** The picked achievements with the highest tier taken of each (unpicked: the 3 best). */
  async showcaseOf(userId: number, raw: string | null): Promise<{ id: string; tier: number }[]> {
    const claims = await this.prisma.achievementClaim.groupBy({ by: ['achId'], where: { userId }, _max: { tier: true } });
    const best = new Map(claims.map((c) => [c.achId, c._max.tier ?? 0]));
    const picked = (raw ?? '').split(',').filter((id) => best.has(id));
    const ids = picked.length
      ? picked
      : [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
    return ids.map((id) => ({ id, tier: best.get(id)! }));
  }

  /** Up to 3 achievements (with at least one tier taken) shown on the player card. */
  async setShowcase(userId: number, raw: unknown) {
    const ids = Array.isArray(raw) ? [...new Set(raw.map(String))].slice(0, 3) : [];
    if (ids.some((id) => !achievementById(id))) throw new BadRequestException('Bilinmeyen başarım.');
    const owned = await this.prisma.achievementClaim.findMany({ where: { userId, achId: { in: ids } }, select: { achId: true }, distinct: ['achId'] });
    if (owned.length !== ids.length) throw new BadRequestException('Bu başarımı henüz kazanmadın.');
    const value = ids.join(',') || null;
    await this.prisma.user.update({ where: { id: userId }, data: { showcase: value } });
    return { showcase: await this.showcaseOf(userId, value) };
  }

  // ------------------------------------------------------------ block

  async blocks(userId: number) {
    const rows = await this.prisma.userBlock.findMany({
      where: { userId },
      include: { blocked: { select: { id: true, username: true, avatar: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return { blocked: rows.map((r) => r.blocked) };
  }

  async block(userId: number, targetId: number) {
    if (userId === targetId) throw new BadRequestException('Kendini engelleyemezsin.');
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw new NotFoundException('Kullanıcı bulunamadı.');
    await this.prisma.$transaction([
      this.prisma.userBlock.upsert({
        where: { userId_blockedId: { userId, blockedId: targetId } },
        create: { userId, blockedId: targetId },
        update: {},
      }),
      // Blocking ends the friendship and any request between the two.
      this.prisma.friendship.deleteMany({
        where: { OR: [{ userId, friendId: targetId }, { userId: targetId, friendId: userId }] },
      }),
    ]);
    return this.blocks(userId);
  }

  async unblock(userId: number, targetId: number) {
    await this.prisma.userBlock.deleteMany({ where: { userId, blockedId: targetId } });
    return this.blocks(userId);
  }

  isBlockedBetween(a: number, b: number) {
    return blockedBetween(this.prisma, a, b);
  }

  // ------------------------------------------------------------ report

  async report(userId: number, body: { targetId?: unknown; reason?: unknown; note?: unknown; context?: unknown }) {
    const targetId = Number(body.targetId);
    if (!Number.isInteger(targetId) || targetId === userId) throw new BadRequestException('Geçersiz oyuncu.');
    const reason = String(body.reason ?? '');
    if (!(REPORT_REASONS as readonly string[]).includes(reason)) throw new BadRequestException('Şikâyet sebebi seç.');
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) || null : null;
    const context = typeof body.context === 'string' ? body.context.trim().slice(0, 64) || null : null;
    const target = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw new NotFoundException('Kullanıcı bulunamadı.');

    const since = new Date(Date.now() - 86_400_000);
    const today = await this.prisma.playerReport.count({ where: { reporterId: userId, createdAt: { gte: since } } });
    if (today >= REPORTS_PER_DAY) throw new BadRequestException('Bugün çok fazla şikâyet gönderdin. Yarın tekrar dene.');
    // A second report on the same player the same day updates the first instead of piling up.
    const open = await this.prisma.playerReport.findFirst({
      where: { reporterId: userId, targetId, status: 'open', createdAt: { gte: since } },
    });
    if (open) {
      await this.prisma.playerReport.update({ where: { id: open.id }, data: { reason, note: note ?? open.note, context: context ?? open.context } });
    } else {
      await this.prisma.playerReport.create({ data: { reporterId: userId, targetId, reason, note, context } });
    }
    return { ok: true };
  }

  // ------------------------------------------------------------ mail (Posta kutusu)

  /** Mail this player can see: personal ones + broadcasts sent after they signed up. */
  private async visibleMail(userId: number, take = 50) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true } });
    return this.prisma.inboxMessage.findMany({
      where: {
        OR: [{ userId }, { userId: null, createdAt: { gte: me.createdAt } }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
        NOT: { states: { some: { userId, deletedAt: { not: null } } } },
      },
      include: { states: { where: { userId } } },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async inbox(userId: number) {
    const rows = await this.visibleMail(userId);
    const itemIds = [...new Set(rows.map((r) => r.itemId).filter((x): x is string => !!x))];
    const items = itemIds.length
      ? await this.prisma.item.findMany({ where: { id: { in: itemIds } }, select: { id: true, name: true, type: true, value: true } })
      : [];
    const messages = rows.map((m) => {
      const s = m.states[0];
      const hasGift = m.coins > 0 || m.gems > 0 || m.energy > 0 || !!m.itemId;
      return {
        id: m.id,
        kind: m.kind,
        title: parseText(m.title),
        body: parseText(m.body),
        coins: m.coins,
        gems: m.gems,
        energy: m.energy,
        item: items.find((i) => i.id === m.itemId) ?? null,
        hasGift,
        createdAt: m.createdAt.getTime(),
        expiresAt: m.expiresAt?.getTime() ?? null,
        read: !!s?.readAt,
        claimed: !!s?.claimedAt,
      };
    });
    return { messages, unread: messages.filter((m) => !m.read).length };
  }

  private async findVisible(userId: number, id: number) {
    const rows = await this.visibleMail(userId, 200);
    const m = rows.find((r) => r.id === id);
    if (!m) throw new NotFoundException('Mesaj bulunamadı.');
    return m;
  }

  async readMail(userId: number, id: number) {
    await this.findVisible(userId, id);
    const now = new Date();
    await this.prisma.inboxState.upsert({
      where: { messageId_userId: { messageId: id, userId } },
      create: { messageId: id, userId, readAt: now },
      update: { readAt: now },
    });
    return this.inbox(userId);
  }

  async readAllMail(userId: number) {
    const rows = await this.visibleMail(userId, 200);
    const now = new Date();
    for (const m of rows.filter((r) => !r.states[0]?.readAt)) {
      await this.prisma.inboxState.upsert({
        where: { messageId_userId: { messageId: m.id, userId } },
        create: { messageId: m.id, userId, readAt: now },
        update: { readAt: now },
      });
    }
    return this.inbox(userId);
  }

  async claimMail(userId: number, id: number) {
    const m = await this.findVisible(userId, id);
    if (!(m.coins > 0 || m.gems > 0 || m.energy > 0 || m.itemId)) throw new BadRequestException('Bu mesajda hediye yok.');
    const now = new Date();
    const already = 'Bu hediyeyi zaten aldın.';
    try {
      await this.prisma.inboxState.create({ data: { messageId: id, userId, readAt: now } });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // the row is already there: fine
    }
    try {
      await this.giveMail(userId, m, now, already);
    } catch (e) {
      // A parallel tap won the race: the database rolled this one back.
      if (isWriteConflict(e)) throw new BadRequestException(already);
      throw e;
    }
    return { ...(await this.inbox(userId)), user: await this.users.publicProfile(userId) };
  }

  private giveMail(userId: number, m: { id: number; coins: number; gems: number; energy: number; itemId: string | null }, now: Date, already: string) {
    const id = m.id;
    return this.prisma.$transaction(async (tx) => {
      // Conditional flip: two parallel taps can't both take the gift.
      const taken = await tx.inboxState.updateMany({ where: { messageId: id, userId, claimedAt: null }, data: { claimedAt: now, readAt: now } });
      if (taken.count === 0) throw new BadRequestException(already);
      const note = 'Posta hediyesi';
      if (m.coins > 0) await applyCoins(tx, userId, m.coins, 'mail', m.id, note);
      if (m.gems > 0) await applyGems(tx, userId, m.gems, 'mail', m.id, note);
      if (m.energy > 0) {
        await lockUser(tx, userId);
        const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { energy: true, energyAt: true, energyDay: true } });
        const next = addEnergy(settleEnergy({ energy: u.energy, at: u.energyAt, day: u.energyDay }, now), m.energy, now);
        await tx.user.update({ where: { id: userId }, data: { energy: next.energy, energyAt: next.at, energyDay: next.day } });
      }
      if (m.itemId) {
        const owned = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId: m.itemId } } });
        const gone = (await tx.item.findUnique({ where: { id: m.itemId }, select: { managed: true } }))?.managed === 'deleted';
        if (!owned && !gone) await tx.userItem.create({ data: { userId, itemId: m.itemId, pricePaid: 0 } });
      }
    });
  }

  async deleteMail(userId: number, id: number) {
    const m = await this.findVisible(userId, id);
    const s = m.states[0];
    if ((m.coins > 0 || m.gems > 0 || m.energy > 0 || m.itemId) && !s?.claimedAt) throw new BadRequestException('Önce hediyeyi al.');
    const now = new Date();
    await this.prisma.inboxState.upsert({
      where: { messageId_userId: { messageId: id, userId } },
      create: { messageId: id, userId, readAt: now, deletedAt: now },
      update: { deletedAt: now },
    });
    return this.inbox(userId);
  }

  // ------------------------------------------------------------ invite rewards

  private async ensureInviteCode(userId: number): Promise<string> {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { inviteCode: true } });
    if (u.inviteCode) return u.inviteCode;
    for (let i = 0; i < 6; i++) {
      const code = Array.from({ length: 6 }, () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)]).join('');
      try {
        await this.prisma.user.update({ where: { id: userId }, data: { inviteCode: code } });
        return code;
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
      }
    }
    throw new BadRequestException('Davet kodu oluşturulamadı, tekrar dene.');
  }

  async referral(userId: number) {
    const code = await this.ensureInviteCode(userId);
    const r = LIVE.economy.referral;
    const [invitees, me] = await Promise.all([
      this.prisma.user.findMany({
        where: { referredById: userId },
        select: { id: true, username: true, avatar: true, xp: true, referralRewardedAt: true, createdAt: true, ...REFERRAL_CHECK },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { signupIpHash: true, lastIpHash: true } }),
    ]);
    const rewarded = invitees.filter((i) => i.referralRewardedAt).length;
    return {
      code,
      inviteeCoins: r.inviteeCoins,
      inviterCoins: r.inviterCoins,
      inviterGems: r.inviterGems,
      level: r.level,
      maxRewards: r.maxRewards,
      rewarded,
      invitees: invitees.map((i) => {
        const level = levelInfo(i.xp).level;
        const blocked = referralBlock(i, me);
        return {
          id: i.id,
          username: i.username,
          avatar: i.avatar,
          level,
          rewarded: !!i.referralRewardedAt,
          /** Why the reward can't be taken even at the level: 'verify' (no confirmed e-mail) or 'network'. */
          blocked,
          ready: !i.referralRewardedAt && !blocked && level >= r.level && rewarded < r.maxRewards,
        };
      }),
    };
  }

  async claimReferral(userId: number, inviteeId: number) {
    const r = LIVE.economy.referral;
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const done = await tx.user.count({ where: { referredById: userId, referralRewardedAt: { not: null } } });
      if (done >= r.maxRewards) throw new BadRequestException('Davet ödülü sınırına ulaştın.');
      // A second account of the inviter isn't a new player: it needs its own confirmed
      // e-mail (or Google/Facebook) and must not come from the inviter's network.
      const [invitee, me] = await Promise.all([
        tx.user.findFirst({ where: { id: inviteeId, referredById: userId }, select: REFERRAL_CHECK }),
        tx.user.findUniqueOrThrow({ where: { id: userId }, select: { signupIpHash: true, lastIpHash: true } }),
      ]);
      const blocked = invitee ? referralBlock(invitee, me) : null;
      if (blocked === 'verify') throw new BadRequestException('Davet ettiğin oyuncu e-postasını doğrulamadan ödül alınamaz.');
      if (blocked === 'network') throw new BadRequestException('Aynı ağdan açılan hesaplar için davet ödülü verilmez.');
      const taken = await tx.user.updateMany({
        where: { id: inviteeId, referredById: userId, referralRewardedAt: null, xp: { gte: xpForLevel(r.level) } },
        data: { referralRewardedAt: new Date() },
      });
      if (taken.count === 0) throw new BadRequestException('Bu davet ödülü şu an alınamaz.');
      const note = 'Davet ödülü';
      if (r.inviterCoins > 0) await applyCoins(tx, userId, r.inviterCoins, 'referral', inviteeId, note);
      if (r.inviterGems > 0) await applyGems(tx, userId, r.inviterGems, 'referral', inviteeId, note);
    });
    return { ...(await this.referral(userId)), user: await this.users.publicProfile(userId) };
  }

  // ------------------------------------------------------------ achievements

  private async metrics(userId: number): Promise<Record<AchMetric, number>> {
    const [m, user, streak, friends, items, daily, quests, invites] = await Promise.all([
      this.prisma.$queryRaw<Record<string, bigint | number | null>[]>`
        SELECT
          COUNT(*) AS matches,
          COALESCE(SUM(mp.placement = 1 AND m.player_count > 1), 0) AS wins,
          COALESCE(SUM(mp.placement = 1 AND m.player_count > 1 AND m.game_type = 'jigsaw'), 0) AS winsJigsaw,
          COALESCE(SUM(mp.placement = 1 AND m.player_count > 1 AND m.game_type = 'sudoku'), 0) AS winsSudoku,
          COALESCE(SUM(mp.placement = 1 AND m.player_count > 1 AND m.game_type = 'memory'), 0) AS winsMemory,
          COALESCE(SUM(mp.placement = 1 AND m.kind IN (${Prisma.join(ONLINE_KINDS)}) AND (SELECT COUNT(*) FROM match_players x WHERE x.match_id = m.id AND x.user_id IS NOT NULL) > 1), 0) AS onlineWins,
          COALESCE(SUM(mp.placement = 1 AND m.player_count > 1 AND m.kind = 'royale'), 0) AS royaleWins
        FROM match_players mp JOIN matches m ON m.id = mp.match_id
        WHERE mp.user_id = ${userId} AND mp.practice = 0
      `,
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } }),
      this.prisma.dailyClaim.aggregate({ where: { userId }, _max: { streak: true } }),
      this.prisma.friendship.count({ where: { status: 'accepted', OR: [{ userId }, { friendId: userId }] } }),
      this.prisma.userItem.count({ where: { userId } }),
      this.prisma.dailyChallengeRun.count({ where: { userId, finishedAt: { not: null } } }),
      this.prisma.questClaim.count({ where: { userId } }),
      this.prisma.user.count({ where: { referredById: userId, referralRewardedAt: { not: null } } }),
    ]);
    const row = m[0] ?? {};
    const n = (k: string) => Number(row[k] ?? 0);
    return {
      matches: n('matches'),
      wins: n('wins'),
      winsJigsaw: n('winsJigsaw'),
      winsSudoku: n('winsSudoku'),
      winsMemory: n('winsMemory'),
      onlineWins: n('onlineWins'),
      royaleWins: n('royaleWins'),
      level: levelInfo(user.xp).level,
      streak: streak._max.streak ?? 0,
      friends,
      items,
      dailyChallenge: daily,
      quests,
      invites,
    };
  }

  async achievements(userId: number) {
    const [values, claims] = await Promise.all([
      this.metrics(userId),
      this.prisma.achievementClaim.findMany({ where: { userId }, select: { achId: true, tier: true } }),
    ]);
    const claimed = new Set(claims.map((c) => `${c.achId}:${c.tier}`));
    const list = ACHIEVEMENTS.map((a) => {
      const value = values[a.metric];
      const reached = reachedTiers(a, value);
      const tiers = a.tiers.map((target, i) => ({
        tier: i + 1,
        target,
        ...tierReward(i),
        reached: i < reached,
        claimed: claimed.has(`${a.id}:${i + 1}`),
      }));
      return { id: a.id, value, reached, total: a.tiers.length, tiers, ready: tiers.filter((t) => t.reached && !t.claimed).length };
    });
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { showcase: true } });
    return { achievements: list, ready: list.reduce((s, a) => s + a.ready, 0), showcase: (me?.showcase ?? '').split(',').filter(Boolean) };
  }

  /** Only the count, for the lobby badge. */
  async achievementsReady(userId: number): Promise<number> {
    return (await this.achievements(userId)).ready;
  }

  async claimAchievement(userId: number, achId: string, tier: number) {
    const def = achievementById(achId);
    if (!def || !Number.isInteger(tier) || tier < 1 || tier > def.tiers.length) throw new BadRequestException('Geçersiz başarım.');
    const values = await this.metrics(userId);
    if (values[def.metric] < def.tiers[tier - 1]) throw new BadRequestException('Bu kademeye henüz ulaşmadın.');
    const reward = tierReward(tier - 1);
    try {
      await this.prisma.$transaction(async (tx) => {
        // Primary key (user, achievement, tier): a second claim fails here and rolls back.
        await tx.achievementClaim.create({ data: { userId, achId, tier, coins: reward.coins, gems: reward.gems } });
        const note = `Başarım: ${achId} ${tier}`;
        if (reward.coins > 0) await applyCoins(tx, userId, reward.coins, 'achievement', `${achId}:${tier}`, note);
        if (reward.gems > 0) await applyGems(tx, userId, reward.gems, 'achievement', `${achId}:${tier}`, note);
      });
    } catch (e) {
      if (isUniqueViolation(e) || isWriteConflict(e)) throw new BadRequestException('Bu ödülü zaten aldın.');
      throw e;
    }
    return { ...(await this.achievements(userId)), user: await this.users.publicProfile(userId) };
  }
}

/** What an invitee needs for the invite reward check. */
const REFERRAL_CHECK = { emailVerifiedAt: true, googleId: true, facebookId: true, signupIpHash: true } as const;

/**
 * Why an invite reward can't be paid: the invitee has no confirmed e-mail (or social
 * account), or was made on the inviter's own network. null: fine.
 */
export function referralBlock(
  invitee: { emailVerifiedAt: Date | null; googleId: string | null; facebookId: string | null; signupIpHash: string | null },
  inviter: { signupIpHash: string | null; lastIpHash: string | null },
): 'verify' | 'network' | null {
  if (!invitee.emailVerifiedAt && !invitee.googleId && !invitee.facebookId) return 'verify';
  const ip = invitee.signupIpHash;
  if (ip && (ip === inviter.signupIpHash || ip === inviter.lastIpHash)) return 'network';
  return null;
}
