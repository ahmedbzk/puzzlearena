import { Throttle } from '@nestjs/throttler';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { ChatGateway } from '../chat/chat.gateway';
import { ChatModule } from '../chat/chat.module';
import { LIMIT } from '../common/throttle';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { levelInfo } from '../users/progression';
import { clanWeek } from './clan-points';
import {
  CLAN_BADGES,
  CLAN_CHEST_TIERS,
  CLAN_COLORS,
  CLAN_CREATE_COST,
  CLAN_UNLOCK_LEVEL,
  CLAN_MAX_MEMBERS,
  ClanRole,
  ClanRuleError,
  canKick,
  canManageRequests,
  chestTier,
  cleanClanDescription,
  cleanClanName,
  cleanClanTag,
  nextLeader,
} from './clan-rules';

type Json = Record<string, unknown>;
const ONLINE_MS = 2 * 60 * 1000;

type Tx = Prisma.TransactionClient;

/**
 * Clans: found one (gold), join an open one or ask to join a closed one, roles
 * (leader / officer / member), weekly points from members' matches and a weekly chest.
 * The clan's chat lives in the chat gateway (room "clan:<id>").
 */
@Injectable()
export class ClansService {
  constructor(
    private prisma: PrismaService,
    private chat: ChatGateway,
  ) {}

  // ------------------------------------------------------------ reading

  /** Search by name or tag; without a query, the strongest clans this week. */
  async list(userId: number, rawQ: unknown) {
    const q = typeof rawQ === 'string' ? rawQ.trim().slice(0, 20) : '';
    const week = clanWeek().key;
    const clans = await this.prisma.clan.findMany({
      where: q ? { OR: [{ name: { contains: q } }, { tag: { contains: q.toLocaleUpperCase('en') } }] } : undefined,
      include: { _count: { select: { members: true } }, members: { where: { role: 'leader' }, take: 1, select: { user: { select: { username: true } } } } },
      take: 200,
    });
    const points = await this.weekTotals(clans.map((c) => c.id), week);
    const rows = clans
      .map((c) => ({ ...this.summary(c, c._count.members), leader: c.members[0]?.user.username ?? null, weekPoints: points.get(c.id) ?? 0 }))
      .sort((a, b) => b.weekPoints - a.weekPoints || b.members - a.members || a.id - b.id)
      .slice(0, 50);
    const [mine, requests] = await Promise.all([
      this.prisma.clanMember.findUnique({ where: { userId }, select: { clanId: true } }),
      this.prisma.clanRequest.findMany({ where: { userId }, select: { clanId: true } }),
    ]);
    return { clans: rows, myClanId: mine?.clanId ?? null, requested: requests.map((r) => r.clanId), createCost: CLAN_CREATE_COST, badges: CLAN_BADGES, colors: CLAN_COLORS };
  }

  /** Weekly ladder: every clan with points this week. */
  async leaderboard() {
    const week = clanWeek();
    const totals = await this.prisma.clanWeekPoint.groupBy({ by: ['clanId'], where: { week: week.key }, _sum: { points: true }, orderBy: { _sum: { points: 'desc' } }, take: 50 });
    const clans = await this.prisma.clan.findMany({ where: { id: { in: totals.map((t) => t.clanId) } }, include: { _count: { select: { members: true } } } });
    return {
      week: week.key,
      endsAt: week.end.getTime(),
      clans: totals
        .map((t, i) => {
          const c = clans.find((x) => x.id === t.clanId);
          return c ? { rank: i + 1, ...this.summary(c, c._count.members), weekPoints: t._sum.points ?? 0 } : null;
        })
        .filter(Boolean),
    };
  }

  /** My clan (or null) with members, requests for officers, and the chest. */
  async mine(userId: number) {
    const m = await this.prisma.clanMember.findUnique({ where: { userId } });
    if (!m) return { clan: null, chest: await this.chestView(userId, null) };
    return { clan: await this.detail(m.clanId, userId), chest: await this.chestView(userId, m.clanId) };
  }

  async view(userId: number, clanId: number) {
    return { clan: await this.detail(clanId, userId) };
  }

  private async detail(clanId: number, viewerId: number) {
    const clan = await this.prisma.clan.findUnique({
      where: { id: clanId },
      include: {
        members: { include: { user: { select: { id: true, username: true, avatar: true, xp: true, lastSeenAt: true } } } },
      },
    });
    if (!clan) throw new NotFoundException('Klan bulunamadı.');
    const week = clanWeek().key;
    const pts = await this.prisma.clanWeekPoint.findMany({ where: { clanId, week } });
    const ptsOf = (uid: number) => pts.find((p) => p.userId === uid)?.points ?? 0;
    const weekPoints = pts.reduce((s, p) => s + p.points, 0);
    const now = Date.now();
    const order: Record<string, number> = { leader: 0, officer: 1, member: 2 };
    const members = clan.members
      .map((m) => ({
        id: m.user.id,
        username: m.user.username,
        avatar: m.user.avatar,
        level: levelInfo(m.user.xp).level,
        role: m.role as ClanRole,
        weekPoints: ptsOf(m.user.id),
        online: !!m.user.lastSeenAt && now - m.user.lastSeenAt.getTime() < ONLINE_MS,
        joinedAt: m.joinedAt.getTime(),
      }))
      .sort((a, b) => order[a.role] - order[b.role] || b.weekPoints - a.weekPoints || a.joinedAt - b.joinedAt);
    const me = members.find((x) => x.id === viewerId);
    const myRole = me?.role ?? null;
    const requests =
      myRole && canManageRequests(myRole)
        ? (
            await this.prisma.clanRequest.findMany({
              where: { clanId },
              orderBy: { createdAt: 'asc' },
              include: { user: { select: { id: true, username: true, avatar: true, xp: true } } },
            })
          ).map((r) => ({ id: r.user.id, username: r.user.username, avatar: r.user.avatar, level: levelInfo(r.user.xp).level, at: r.createdAt.getTime() }))
        : [];
    const rank = weekPoints > 0 ? await this.weekRank(clanId, weekPoints, week) : null;
    return {
      ...this.summary(clan, members.length),
      weekPoints,
      rank,
      members,
      requests,
      myRole,
      maxMembers: CLAN_MAX_MEMBERS,
      chestTiers: CLAN_CHEST_TIERS,
      thisWeekTier: chestTier(weekPoints),
      weekEndsAt: clanWeek().end.getTime(),
    };
  }

  private summary(c: { id: number; name: string; tag: string; badge: string; color: string; description: string; open: boolean; minLevel: number }, members: number) {
    return { id: c.id, name: c.name, tag: c.tag, badge: c.badge, color: c.color, description: c.description, open: c.open, minLevel: Math.max(CLAN_UNLOCK_LEVEL, c.minLevel), members, maxMembers: CLAN_MAX_MEMBERS };
  }

  private async weekTotals(ids: number[], week: string): Promise<Map<number, number>> {
    if (!ids.length) return new Map();
    const rows = await this.prisma.clanWeekPoint.groupBy({ by: ['clanId'], where: { week, clanId: { in: ids } }, _sum: { points: true } });
    return new Map(rows.map((r) => [r.clanId, r._sum.points ?? 0]));
  }

  private async weekRank(clanId: number, points: number, week: string): Promise<number> {
    const rows = await this.prisma.clanWeekPoint.groupBy({ by: ['clanId'], where: { week }, _sum: { points: true } });
    return 1 + rows.filter((r) => r.clanId !== clanId && (r._sum.points ?? 0) > points).length;
  }

  // ------------------------------------------------------------ joining

  async create(user: AuthUser, b: Json) {
    const name = this.rule(() => cleanClanName(b.name));
    const tag = this.rule(() => cleanClanTag(b.tag));
    const description = this.rule(() => cleanClanDescription(b.description));
    const badge = CLAN_BADGES.includes(b.badge as (typeof CLAN_BADGES)[number]) ? String(b.badge) : CLAN_BADGES[0];
    const color = CLAN_COLORS.includes(b.color as (typeof CLAN_COLORS)[number]) ? String(b.color) : CLAN_COLORS[0];
    const open = b.open !== false;
    const minLevel = this.minLevel(b.minLevel);
    try {
      const me = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { xp: true } });
      if (levelInfo(me.xp).level < CLAN_UNLOCK_LEVEL) throw new BadRequestException(`Klanlar ${CLAN_UNLOCK_LEVEL}. seviyede açılır.`);
      const clan = await this.prisma.$transaction(async (tx) => {
        if (await tx.clanMember.findUnique({ where: { userId: user.id } })) throw new BadRequestException('Zaten bir klandasın.');
        const c = await tx.clan.create({ data: { name, tag, badge, color, description, open, minLevel } });
        await tx.clanMember.create({ data: { userId: user.id, clanId: c.id, role: 'leader' } });
        await tx.clanRequest.deleteMany({ where: { userId: user.id } });
        await applyCoins(tx, user.id, -CLAN_CREATE_COST, 'clan', c.id, `Klan kuruldu: ${name}`);
        return c;
      });
      await this.system(clan.id, user.id, 'join');
      this.chat.clanMoved(user.id);
      return this.mine(user.id);
    } catch (e) {
      if (isUniqueViolation(e)) throw new BadRequestException('Bu klan adı veya etiketi alınmış.');
      throw e;
    }
  }

  /** Open clan: join now. Closed clan: leave a request. */
  async join(userId: number, clanId: number) {
    const [clan, user] = await Promise.all([
      this.prisma.clan.findUnique({ where: { id: clanId } }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { xp: true } }),
    ]);
    if (!clan) throw new NotFoundException('Klan bulunamadı.');
    if (await this.prisma.clanMember.findUnique({ where: { userId } })) throw new BadRequestException('Zaten bir klandasın. Önce ayrılman gerekir.');
    if (levelInfo(user.xp).level < CLAN_UNLOCK_LEVEL) throw new BadRequestException(`Klanlar ${CLAN_UNLOCK_LEVEL}. seviyede açılır.`);
    if (levelInfo(user.xp).level < clan.minLevel) throw new BadRequestException(`Bu klana girmek için en az ${clan.minLevel}. seviye olmalısın.`);
    if (!clan.open) {
      await this.prisma.clanRequest.upsert({ where: { clanId_userId: { clanId, userId } }, create: { clanId, userId }, update: {} });
      this.chat.clanNotice(clanId, 'requests');
      return { requested: true };
    }
    await this.addMember(clanId, userId);
    return { joined: true, ...(await this.mine(userId)) };
  }

  async cancelRequest(userId: number, clanId: number) {
    await this.prisma.clanRequest.deleteMany({ where: { clanId, userId } });
    this.chat.clanNotice(clanId, 'requests');
    return { ok: true };
  }

  private async addMember(clanId: number, userId: number): Promise<void> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const count = await tx.clanMember.count({ where: { clanId } });
        if (count >= CLAN_MAX_MEMBERS) throw new BadRequestException('Klan dolu.');
        await tx.clanMember.create({ data: { userId, clanId, role: 'member' } });
        await tx.clanRequest.deleteMany({ where: { userId } });
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new BadRequestException('Oyuncu zaten bir klanda.');
      throw e;
    }
    await this.system(clanId, userId, 'join');
    this.chat.clanMoved(userId);
    this.chat.clanNotice(clanId, 'members');
  }

  async leave(userId: number) {
    const m = await this.prisma.clanMember.findUnique({ where: { userId } });
    if (!m) throw new BadRequestException('Bir klanda değilsin.');
    const clanId = m.clanId;
    let disbanded = false;
    let heir: number | null = null;
    await this.prisma.$transaction(async (tx) => {
      const members = await tx.clanMember.findMany({ where: { clanId } });
      if (members.length <= 1) {
        await tx.clan.delete({ where: { id: clanId } });
        disbanded = true;
        return;
      }
      await tx.clanMember.delete({ where: { userId } });
      if (m.role === 'leader') {
        const next = nextLeader(members, userId)!;
        await tx.clanMember.update({ where: { userId: next.userId }, data: { role: 'leader' } });
        heir = next.userId;
      }
    });
    this.chat.clanMoved(userId, clanId);
    if (!disbanded) {
      await this.system(clanId, userId, 'leave');
      if (heir !== null) await this.system(clanId, heir, 'leader');
      this.chat.clanNotice(clanId, 'members');
    }
    return { left: true, disbanded };
  }

  // ------------------------------------------------------------ managing

  async answerRequest(actorId: number, targetId: number, accept: boolean) {
    const actor = await this.role(actorId);
    if (!canManageRequests(actor.role)) throw new ForbiddenException('İstekleri yalnız lider ve yardımcılar yönetir.');
    const req = await this.prisma.clanRequest.findUnique({ where: { clanId_userId: { clanId: actor.clanId, userId: targetId } } });
    if (!req) throw new NotFoundException('İstek bulunamadı.');
    if (accept) {
      if (await this.prisma.clanMember.findUnique({ where: { userId: targetId } })) {
        await this.prisma.clanRequest.deleteMany({ where: { userId: targetId } });
        throw new BadRequestException('Bu oyuncu başka bir klana girmiş.');
      }
      await this.addMember(actor.clanId, targetId);
    } else {
      await this.prisma.clanRequest.delete({ where: { clanId_userId: { clanId: actor.clanId, userId: targetId } } });
      this.chat.clanNotice(actor.clanId, 'requests');
    }
    return this.mine(actorId);
  }

  async kick(actorId: number, targetId: number) {
    const actor = await this.role(actorId);
    const target = await this.prisma.clanMember.findUnique({ where: { userId: targetId } });
    if (!target || target.clanId !== actor.clanId) throw new NotFoundException('Oyuncu bu klanda değil.');
    if (targetId === actorId || !canKick(actor.role, target.role as ClanRole)) throw new ForbiddenException('Bu oyuncuyu çıkaramazsın.');
    await this.prisma.clanMember.delete({ where: { userId: targetId } });
    await this.system(actor.clanId, targetId, 'kick');
    this.chat.clanMoved(targetId, actor.clanId);
    this.chat.clanNotice(actor.clanId, 'members');
    return this.mine(actorId);
  }

  /** Leader only: member ↔ officer, or hand over the lead. */
  async setRole(actorId: number, targetId: number, role: 'officer' | 'member' | 'leader') {
    const actor = await this.role(actorId);
    if (actor.role !== 'leader') throw new ForbiddenException('Rolleri yalnız lider değiştirir.');
    const target = await this.prisma.clanMember.findUnique({ where: { userId: targetId } });
    if (!target || target.clanId !== actor.clanId || targetId === actorId) throw new NotFoundException('Oyuncu bu klanda değil.');
    if (role === 'leader') {
      await this.prisma.$transaction([
        this.prisma.clanMember.update({ where: { userId: actorId }, data: { role: 'officer' } }),
        this.prisma.clanMember.update({ where: { userId: targetId }, data: { role: 'leader' } }),
      ]);
      await this.system(actor.clanId, targetId, 'leader');
    } else {
      if (target.role === role) return this.mine(actorId);
      await this.prisma.clanMember.update({ where: { userId: targetId }, data: { role } });
      await this.system(actor.clanId, targetId, role === 'officer' ? 'promote' : 'demote');
    }
    this.chat.clanNotice(actor.clanId, 'members');
    return this.mine(actorId);
  }

  async settings(actorId: number, b: Json) {
    const actor = await this.role(actorId);
    if (actor.role !== 'leader') throw new ForbiddenException('Klan ayarlarını yalnız lider değiştirir.');
    const data: Prisma.ClanUpdateInput = {};
    if (b.description !== undefined) data.description = this.rule(() => cleanClanDescription(b.description));
    if (b.open !== undefined) data.open = b.open !== false;
    if (b.minLevel !== undefined) data.minLevel = this.minLevel(b.minLevel);
    // Badge and colour are the clan's identity: chosen once when it is founded, never changed.
    await this.prisma.clan.update({ where: { id: actor.clanId }, data });
    // Opened up: whoever was waiting gets in, as long as there is room.
    if (data.open === true) {
      const waiting = await this.prisma.clanRequest.findMany({ where: { clanId: actor.clanId }, orderBy: { createdAt: 'asc' } });
      for (const r of waiting) await this.addMember(actor.clanId, r.userId).catch(() => undefined);
    }
    this.chat.clanNotice(actor.clanId, 'members');
    return this.mine(actorId);
  }

  // ------------------------------------------------------------ weekly chest

  /** Last week's chest: tier from the clan the player earned points for, claimable once. */
  private async chestView(userId: number, currentClanId: number | null) {
    const last = clanWeek(1).key;
    const mine = await this.prisma.clanWeekPoint.findFirst({ where: { userId, week: last, points: { gt: 0 } }, orderBy: { points: 'desc' } });
    const claimed = await this.prisma.clanChestClaim.findUnique({ where: { userId_week: { userId, week: last } } });
    if (!mine) return { week: last, tier: 0, coins: 0, claimable: false, claimed: !!claimed, currentClanId };
    const total = (await this.prisma.clanWeekPoint.aggregate({ where: { clanId: mine.clanId, week: last }, _sum: { points: true } }))._sum.points ?? 0;
    const tier = chestTier(total);
    const coins = tier ? CLAN_CHEST_TIERS[tier - 1].coins : 0;
    return { week: last, tier, coins, clanPoints: total, myPoints: mine.points, claimable: tier > 0 && !claimed, claimed: !!claimed, currentClanId };
  }

  async claimChest(userId: number) {
    const view = await this.chestView(userId, null);
    if (!view.claimable) throw new BadRequestException(view.claimed ? 'Bu haftanın sandığını zaten açtın.' : 'Açılacak klan sandığı yok.');
    const last = view.week;
    const mine = await this.prisma.clanWeekPoint.findFirst({ where: { userId, week: last, points: { gt: 0 } }, orderBy: { points: 'desc' } });
    try {
      await this.prisma.$transaction(async (tx: Tx) => {
        await tx.clanChestClaim.create({ data: { userId, week: last, clanId: mine!.clanId, tier: view.tier, coins: view.coins } });
        await applyCoins(tx, userId, view.coins, 'clan', last, `Klan sandığı ${view.tier}. kademe`);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new BadRequestException('Bu haftanın sandığını zaten açtın.');
      throw e;
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { coins: true } });
    return { coins: view.coins, tier: view.tier, balance: user.coins };
  }

  // ------------------------------------------------------------ helpers

  private async role(userId: number): Promise<{ clanId: number; role: ClanRole }> {
    const m = await this.prisma.clanMember.findUnique({ where: { userId } });
    if (!m) throw new BadRequestException('Bir klanda değilsin.');
    return { clanId: m.clanId, role: m.role as ClanRole };
  }

  private minLevel(raw: unknown): number {
    const n = Math.round(Number(raw ?? CLAN_UNLOCK_LEVEL));
    return Number.isFinite(n) ? Math.min(50, Math.max(CLAN_UNLOCK_LEVEL, n)) : CLAN_UNLOCK_LEVEL;
  }

  private rule<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof ClanRuleError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  /** A line in the clan chat: "X joined", "X left" … (the client words it per language). */
  private async system(clanId: number, userId: number, kind: 'join' | 'leave' | 'kick' | 'promote' | 'demote' | 'leader'): Promise<void> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { username: true, avatar: true } });
    if (!u) return;
    await this.chat.clanPost(clanId, { userId, name: u.username, avatar: u.avatar, text: '', kind });
  }
}

@Controller('clans')
@UseGuards(AuthGuard)
export class ClansController {
  constructor(private clans: ClansService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return this.clans.list(user.id, q);
  }

  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.clans.mine(user.id);
  }

  @Get('week')
  week() {
    return this.clans.leaderboard();
  }

  @Get(':id')
  view(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.clans.view(user.id, id);
  }

  @Throttle(LIMIT.claim)
  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: AuthUser, @Body() b: Json) {
    return this.clans.create(user, b ?? {});
  }

  @Throttle(LIMIT.claim)
  @Post(':id/join')
  @HttpCode(200)
  join(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.clans.join(user.id, id);
  }

  @Delete(':id/request')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.clans.cancelRequest(user.id, id);
  }

  @Post('mine/leave')
  @HttpCode(200)
  leave(@CurrentUser() user: AuthUser) {
    return this.clans.leave(user.id);
  }

  @Post('mine/settings')
  @HttpCode(200)
  settings(@CurrentUser() user: AuthUser, @Body() b: Json) {
    return this.clans.settings(user.id, b ?? {});
  }

  @Post('mine/requests/:userId/:answer')
  @HttpCode(200)
  answer(@CurrentUser() user: AuthUser, @Param('userId', ParseIntPipe) target: number, @Param('answer') answer: string) {
    return this.clans.answerRequest(user.id, target, answer === 'accept');
  }

  @Post('mine/members/:userId/kick')
  @HttpCode(200)
  kick(@CurrentUser() user: AuthUser, @Param('userId', ParseIntPipe) target: number) {
    return this.clans.kick(user.id, target);
  }

  @Post('mine/members/:userId/role/:role')
  @HttpCode(200)
  setRole(@CurrentUser() user: AuthUser, @Param('userId', ParseIntPipe) target: number, @Param('role') role: string) {
    if (role !== 'officer' && role !== 'member' && role !== 'leader') throw new BadRequestException('Bilinmeyen rol.');
    return this.clans.setRole(user.id, target, role);
  }

  @Throttle(LIMIT.claim)
  @Post('chest/claim')
  @HttpCode(200)
  claim(@CurrentUser() user: AuthUser) {
    return this.clans.claimChest(user.id);
  }
}

@Module({
  imports: [ChatModule],
  controllers: [ClansController],
  providers: [ClansService],
})
export class ClansModule {}
