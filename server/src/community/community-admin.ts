import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { AdminGuard, AdminUser } from '../admin/admin.guard';
import { assertCanManage } from '../admin/owner';
import { LocalText } from '../live/live-config';
import { PrismaService } from '../prisma/prisma.service';
import { trDay } from '../users/energy';

type AdminReq = { admin: AdminUser };
type Json = Record<string, unknown>;

const PAGE = 30;
const DAY_MS = 86_400_000;
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const int = (v: unknown, name: string, min: number, max: number): number => {
  const n = v === undefined || v === null || v === '' ? 0 : Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException(`${name} ${min}-${max} arasında olmalı.`);
  return n;
};
const localText = (v: unknown, max: number): LocalText => {
  const out: LocalText = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, t] of Object.entries(v)) if (/^[a-z]{2}(-[A-Z]{2})?$/.test(k) && typeof t === 'string' && t.trim()) out[k] = t.trim().slice(0, max);
  }
  return out;
};
/** YYYY-MM-DD n days after `day`. */
const addDays = (day: string, n: number) => new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);

/**
 * Panel side of the community features: player reports, mail & gifts to players,
 * retention / economy numbers and password resets.
 */
@Injectable()
export class CommunityAdminService {
  constructor(private prisma: PrismaService) {}

  private log(admin: AdminUser, action: string, target: string | null, detail?: unknown) {
    return this.prisma.adminLog.create({
      data: {
        adminId: admin.id,
        adminName: admin.username,
        action,
        target: target?.slice(0, 120) ?? null,
        detail: detail === undefined ? null : JSON.stringify(detail).slice(0, 60_000),
      },
    });
  }

  // ------------------------------------------------------------ reports

  async reports(status: string, page: number) {
    const where = status === 'closed' ? { status: 'closed' } : status === 'all' ? {} : { status: 'open' };
    const [total, rows, open] = await Promise.all([
      this.prisma.playerReport.count({ where }),
      this.prisma.playerReport.findMany({
        where,
        include: {
          reporter: { select: { id: true, username: true } },
          target: { select: { id: true, username: true, avatar: true, bannedAt: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
      }),
      this.prisma.playerReport.count({ where: { status: 'open' } }),
    ]);
    // How many open reports each listed player has: many reporters = look first.
    const targetIds = [...new Set(rows.map((r) => r.targetId))];
    const counts = targetIds.length
      ? await this.prisma.playerReport.groupBy({ by: ['targetId'], where: { targetId: { in: targetIds }, status: 'open' }, _count: { _all: true } })
      : [];
    // Evidence: the last private messages between reporter and target (deleted ones included).
    const dms = await Promise.all(
      rows.map((r) =>
        this.prisma.chatMessage.findMany({
          where: { OR: [{ fromId: r.reporterId, toId: r.targetId }, { fromId: r.targetId, toId: r.reporterId }] },
          orderBy: { id: 'desc' },
          take: 30,
          select: { id: true, fromId: true, text: true, createdAt: true, deletedAt: true },
        }),
      ),
    );
    return {
      total,
      open,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      reports: rows.map((r, i) => ({
        messages: dms[i].reverse().map((m) => ({ id: m.id, fromTarget: m.fromId === r.targetId, text: m.text, at: m.createdAt, deleted: !!m.deletedAt })),
        id: r.id,
        reason: r.reason,
        note: r.note,
        context: r.context,
        status: r.status,
        handledBy: r.handledBy,
        createdAt: r.createdAt,
        reporter: r.reporter,
        target: { ...r.target, banned: !!r.target.bannedAt, openReports: counts.find((c) => c.targetId === r.targetId)?._count._all ?? 0 },
      })),
    };
  }

  async openReportCount() {
    return { open: await this.prisma.playerReport.count({ where: { status: 'open' } }) };
  }

  /** Closes one report, or (all = true) every open report about the same player. */
  async closeReport(admin: AdminUser, id: number, all: boolean) {
    const r = await this.prisma.playerReport.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('Şikâyet bulunamadı.');
    const data = { status: 'closed', handledBy: admin.username, handledAt: new Date() };
    const res = all
      ? await this.prisma.playerReport.updateMany({ where: { targetId: r.targetId, status: 'open' }, data })
      : await this.prisma.playerReport.updateMany({ where: { id, status: 'open' }, data });
    await this.log(admin, 'report.close', `#${r.targetId}`, { reportId: id, closed: res.count });
    return { closed: res.count };
  }

  // ------------------------------------------------------------ mail & gifts

  async mail(page: number) {
    // Personal mails of one send share a createdAt/sentBy; list broadcasts and personal mails as rows.
    const [total, rows] = await Promise.all([
      this.prisma.inboxMessage.count({ where: { kind: 'admin' } }),
      this.prisma.inboxMessage.findMany({
        where: { kind: 'admin' },
        include: { user: { select: { username: true } }, _count: { select: { states: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
      }),
    ]);
    const ids = rows.map((r) => r.id);
    const claimed = ids.length
      ? await this.prisma.inboxState.groupBy({ by: ['messageId'], where: { messageId: { in: ids }, claimedAt: { not: null } }, _count: { _all: true } })
      : [];
    const read = ids.length
      ? await this.prisma.inboxState.groupBy({ by: ['messageId'], where: { messageId: { in: ids }, readAt: { not: null } }, _count: { _all: true } })
      : [];
    const parse = (s: string) => {
      try {
        return JSON.parse(s) as LocalText;
      } catch {
        return { tr: s };
      }
    };
    return {
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      mail: rows.map((m) => ({
        id: m.id,
        to: m.user?.username ?? null,
        title: parse(m.title),
        coins: m.coins,
        gems: m.gems,
        energy: m.energy,
        itemId: m.itemId,
        sentBy: m.sentBy,
        createdAt: m.createdAt,
        expiresAt: m.expiresAt,
        read: read.find((r) => r.messageId === m.id)?._count._all ?? 0,
        claimed: claimed.find((r) => r.messageId === m.id)?._count._all ?? 0,
      })),
    };
  }

  async sendMail(admin: AdminUser, b: Json) {
    const title = localText(b.title, 80);
    const body = localText(b.body, 2000);
    if (!title.tr) throw new BadRequestException('Türkçe başlık boş olamaz.');
    const coins = int(b.coins, 'Altın', 0, 100_000);
    const gems = int(b.gems, 'Elmas', 0, 10_000);
    const energy = int(b.energy, 'Enerji', 0, 50);
    const days = int(b.expiresDays, 'Geçerlilik (gün)', 0, 365);
    const itemId = typeof b.itemId === 'string' && b.itemId.trim() ? b.itemId.trim() : null;
    if (itemId && !(await this.prisma.item.findUnique({ where: { id: itemId }, select: { id: true } }))) throw new BadRequestException('Ürün bulunamadı.');
    const expiresAt = days ? new Date(Date.now() + days * DAY_MS) : null;
    const base = {
      kind: 'admin',
      title: JSON.stringify(title),
      body: JSON.stringify(body),
      coins,
      gems,
      energy,
      itemId,
      sentBy: admin.username,
      expiresAt,
    };

    let sent: number;
    if (b.audience === 'all') {
      await this.prisma.inboxMessage.create({ data: { ...base, userId: null } });
      sent = await this.prisma.user.count();
    } else {
      const names = (Array.isArray(b.usernames) ? b.usernames : String(b.usernames ?? '').split(/[,\n]/))
        .map((n) => String(n).trim())
        .filter(Boolean);
      const unique = [...new Set(names)].slice(0, 500);
      if (!unique.length) throw new BadRequestException('En az bir kullanıcı adı yaz.');
      const users = await this.prisma.user.findMany({ where: { username: { in: unique } }, select: { id: true, username: true } });
      const found = new Set(users.map((u) => u.username.toLowerCase()));
      const missing = unique.filter((n) => !found.has(n.toLowerCase()));
      if (missing.length) throw new BadRequestException(`Bulunamayan oyuncular: ${missing.slice(0, 10).join(', ')}`);
      await this.prisma.inboxMessage.createMany({ data: users.map((u) => ({ ...base, userId: u.id })) });
      sent = users.length;
    }
    await this.log(admin, 'mail.send', b.audience === 'all' ? 'herkes' : `${sent} oyuncu`, { title: title.tr, coins, gems, energy, itemId, days });
    return { sent };
  }

  async deleteMail(admin: AdminUser, id: number) {
    const m = await this.prisma.inboxMessage.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Mesaj bulunamadı.');
    await this.prisma.inboxMessage.delete({ where: { id } });
    await this.log(admin, 'mail.delete', `#${id}`, { title: m.title });
    return { ok: true };
  }

  // ------------------------------------------------------------ analytics

  async analytics(rawDays: number) {
    const days = Math.min(90, Math.max(7, rawDays || 30));
    const today = trDay(new Date());
    const first = addDays(today, -(days - 1));
    const since = new Date(new Date(`${first}T00:00:00Z`).getTime() - 3 * 3600_000);

    const [dauRows, cohortRows, activityRows, coinDays, gemDays, coinReasons, gemReasons, totals, sold, flags] = await Promise.all([
      this.prisma.$queryRaw<{ day: string; n: bigint }[]>`
        SELECT day, COUNT(*) AS n FROM user_activity WHERE day >= ${first} GROUP BY day ORDER BY day`,
      this.prisma.$queryRaw<{ id: number; day: string }[]>`
        SELECT id, DATE_FORMAT(DATE_ADD(created_at, INTERVAL 3 HOUR), '%Y-%m-%d') AS day FROM users WHERE created_at >= ${since}`,
      this.prisma.$queryRaw<{ userId: number; day: string }[]>`
        SELECT a.user_id AS userId, a.day FROM user_activity a JOIN users u ON u.id = a.user_id
        WHERE u.created_at >= ${since} AND a.day >= ${first}`,
      this.prisma.$queryRaw<{ day: string; inn: bigint | null; outt: bigint | null }[]>`
        SELECT DATE_FORMAT(DATE_ADD(created_at, INTERVAL 3 HOUR), '%Y-%m-%d') AS day,
               SUM(GREATEST(amount, 0)) AS inn, SUM(LEAST(amount, 0)) AS outt
        FROM coin_transactions WHERE created_at >= ${since} GROUP BY day ORDER BY day`,
      this.prisma.$queryRaw<{ day: string; inn: bigint | null; outt: bigint | null }[]>`
        SELECT DATE_FORMAT(DATE_ADD(created_at, INTERVAL 3 HOUR), '%Y-%m-%d') AS day,
               SUM(GREATEST(amount, 0)) AS inn, SUM(LEAST(amount, 0)) AS outt
        FROM gem_transactions WHERE created_at >= ${since} GROUP BY day ORDER BY day`,
      this.prisma.$queryRaw<{ reason: string; inn: bigint | null; outt: bigint | null }[]>`
        SELECT reason, SUM(GREATEST(amount, 0)) AS inn, SUM(LEAST(amount, 0)) AS outt
        FROM coin_transactions WHERE created_at >= ${since} GROUP BY reason`,
      this.prisma.$queryRaw<{ reason: string; inn: bigint | null; outt: bigint | null }[]>`
        SELECT reason, SUM(GREATEST(amount, 0)) AS inn, SUM(LEAST(amount, 0)) AS outt
        FROM gem_transactions WHERE created_at >= ${since} GROUP BY reason`,
      this.prisma.user.aggregate({ _sum: { coins: true, gems: true }, _count: { _all: true } }),
      // Best sellers: market purchases by item (gold and gem payments together).
      this.prisma.$queryRaw<{ item: string; n: bigint; coins: bigint | null; gems: bigint | null }[]>`
        SELECT t.item, COUNT(*) AS n, SUM(t.coins) AS coins, SUM(t.gems) AS gems FROM (
          SELECT ref_id AS item, -amount AS coins, 0 AS gems FROM coin_transactions WHERE reason = 'item_purchase' AND created_at >= ${since}
          UNION ALL
          SELECT ref_id AS item, 0 AS coins, -amount AS gems FROM gem_transactions WHERE reason = 'item_purchase' AND created_at >= ${since}
        ) t WHERE t.item IS NOT NULL GROUP BY t.item ORDER BY n DESC LIMIT 12`,
      this.prisma.cheatFlag.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { user: { select: { username: true } } },
      }),
    ]);

    const dayList = Array.from({ length: days }, (_, i) => addDays(first, i));
    const num = (v: bigint | number | null | undefined) => Number(v ?? 0);

    // Retention: of the players who signed up on a day, how many came back exactly N days later.
    const active = new Set(activityRows.map((a) => `${a.userId}:${a.day}`));
    const cohorts = new Map<string, number[]>();
    for (const u of cohortRows) cohorts.set(u.day, [...(cohorts.get(u.day) ?? []), u.id]);
    const back = (ids: number[], day: string, n: number) => {
      const target = addDays(day, n);
      if (target > today) return null;
      return ids.filter((id) => active.has(`${id}:${target}`)).length;
    };
    const retention = dayList.map((day) => {
      const ids = cohorts.get(day) ?? [];
      return { day, registered: ids.length, d1: back(ids, day, 1), d3: back(ids, day, 3), d7: back(ids, day, 7) };
    });
    const rate = (key: 'd1' | 'd3' | 'd7') => {
      const rows = retention.filter((r) => r.registered > 0 && r[key] !== null);
      const reg = rows.reduce((s, r) => s + r.registered, 0);
      return reg ? { pct: Math.round((rows.reduce((s, r) => s + (r[key] ?? 0), 0) / reg) * 1000) / 10, players: reg } : { pct: null, players: 0 };
    };

    const series = (rows: { day: string; inn: bigint | null; outt: bigint | null }[]) =>
      dayList.map((day) => {
        const r = rows.find((x) => x.day === day);
        return { day, in: num(r?.inn), out: -num(r?.outt) };
      });
    const reasons = (rows: { reason: string; inn: bigint | null; outt: bigint | null }[]) =>
      rows.map((r) => ({ reason: r.reason, in: num(r.inn), out: -num(r.outt) })).sort((a, b) => b.in + b.out - (a.in + a.out));

    const dau = dayList.map((day) => ({ day, users: num(dauRows.find((r) => r.day === day)?.n) }));
    return {
      days,
      dau,
      retention,
      summary: { d1: rate('d1'), d3: rate('d3'), d7: rate('d7'), avgDau: Math.round((dau.reduce((s, d) => s + d.users, 0) / days) * 10) / 10 },
      economy: {
        coins: series(coinDays),
        gems: series(gemDays),
        coinReasons: reasons(coinReasons),
        gemReasons: reasons(gemReasons),
        circulation: { coins: totals._sum.coins ?? 0, gems: totals._sum.gems ?? 0, players: totals._count._all },
        topItems: sold.map((r) => ({ item: r.item, sold: num(r.n), coins: num(r.coins), gems: num(r.gems) })),
      },
      cheats: flags.map((f) => ({ id: f.id, userId: f.userId, username: f.user.username, kind: f.kind, detail: f.detail, at: f.createdAt })),
    };
  }

  // ------------------------------------------------------------ players

  /** Extra facts for the player drawer. */
  async userExtras(id: number) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      select: { email: true, emailVerifiedAt: true, googleId: true, facebookId: true, referredById: true, inviteCode: true },
    });
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı.');
    const [invitedBy, invites, rewarded, reportsOpen, reportsTotal, blockedBy] = await Promise.all([
      u.referredById ? this.prisma.user.findUnique({ where: { id: u.referredById }, select: { id: true, username: true } }) : null,
      this.prisma.user.count({ where: { referredById: id } }),
      this.prisma.user.count({ where: { referredById: id, referralRewardedAt: { not: null } } }),
      this.prisma.playerReport.count({ where: { targetId: id, status: 'open' } }),
      this.prisma.playerReport.count({ where: { targetId: id } }),
      this.prisma.userBlock.count({ where: { blockedId: id } }),
    ]);
    return { email: u.email, emailVerified: !!u.emailVerifiedAt, google: !!u.googleId, facebook: !!u.facebookId, inviteCode: u.inviteCode, invitedBy, invites, rewarded, reportsOpen, reportsTotal, blockedBy };
  }

  async mute(admin: AdminUser, id: number, raw: unknown) {
    await assertCanManage(this.prisma, admin, id);
    const minutes = Number(raw);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 60 * 24 * 30) throw new BadRequestException('Süre 0-43200 dakika olmalı.');
    const until = minutes ? new Date(Date.now() + minutes * 60_000) : null;
    await this.prisma.user.update({ where: { id }, data: { chatMutedUntil: until } });
    await this.log(admin, minutes ? 'user.mute' : 'user.unmute', `#${id}`, minutes ? { minutes } : undefined);
    return { chatMutedUntil: until };
  }

  /** Sets a temporary password, shown once to the admin, who gives it to the player. */
  async resetPassword(admin: AdminUser, id: number) {
    await assertCanManage(this.prisma, admin, id);
    const u = await this.prisma.user.findUnique({ where: { id }, select: { id: true, username: true } });
    if (!u) throw new NotFoundException('Kullanıcı bulunamadı.');
    const password = Array.from({ length: 10 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join('');
    await this.prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(password, 10) } });
    await this.log(admin, 'user.password_reset', `#${id} ${u.username}`);
    return { password };
  }
}

@Controller('admin')
@UseGuards(AdminGuard)
export class CommunityAdminController {
  constructor(private svc: CommunityAdminService) {}

  @Get('reports')
  reports(@Query('status') status = 'open', @Query('page') page = '1') {
    return this.svc.reports(String(status), Number(page) || 1);
  }

  @Get('reports/count')
  reportCount() {
    return this.svc.openReportCount();
  }

  @Post('reports/:id/close')
  @HttpCode(200)
  close(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Query('all') all?: string) {
    return this.svc.closeReport(req.admin, id, all === '1');
  }

  @Get('mail')
  mail(@Query('page') page = '1') {
    return this.svc.mail(Number(page) || 1);
  }

  @Post('mail')
  @HttpCode(200)
  send(@Req() req: AdminReq, @Body() b: Json) {
    return this.svc.sendMail(req.admin, b);
  }

  @Delete('mail/:id')
  deleteMail(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteMail(req.admin, id);
  }

  @Get('analytics')
  analytics(@Query('days') days = '30') {
    return this.svc.analytics(Number(days));
  }

  @Get('users/:id/extras')
  extras(@Param('id', ParseIntPipe) id: number) {
    return this.svc.userExtras(id);
  }

  @Post('users/:id/password')
  @HttpCode(200)
  resetPassword(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.resetPassword(req.admin, id);
  }

  /** Global chat mute: minutes (0 = lift it). */
  @Post('users/:id/mute')
  @HttpCode(200)
  mute(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: { minutes?: unknown }) {
    return this.svc.mute(req.admin, id, b?.minutes);
  }
}
