import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AdminGuard, AdminUser } from '../admin/admin.guard';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { LIVE, LocalText, NoteRule } from '../live/live-config';
import { PrismaService } from '../prisma/prisma.service';
import { CLAN_UNLOCK_LEVEL } from '../clans/clan-rules';
import { levelInfo } from '../users/progression';

type Json = Record<string, unknown>;
type AdminReq = { admin: AdminUser };

const DAY_MS = 86_400_000;
const PAGE = 30;
/** The bell shows this many at most (newest first). */
const LIST_MAX = 40;

/** The panel's rule for a kind; unknown kinds go 30 days after reading. */
const ruleFor = (kind: string): NoteRule => LIVE.notifications.rules[kind] ?? { keep: 'days', days: 30 };

/** Sent once, the first time a player at the clan level opens the app without a clan. */
const CLAN_UNLOCK_NOTE = {
  kind: 'clan_unlock',
  route: '/?modal=clan',
  title: {
    tr: 'Klanlar açıldı! 🛡️',
    en: 'Clans unlocked! 🛡️',
    de: 'Clans freigeschaltet! 🛡️',
    es: '¡Clanes desbloqueados! 🛡️',
    it: 'Clan sbloccati! 🛡️',
    ru: 'Кланы открыты! 🛡️',
  },
  body: {
    tr: `${CLAN_UNLOCK_LEVEL}. seviyeye ulaştın. Artık bir klana katılabilir ya da kendi klanını kurabilirsin: klan sohbeti, haftalık sandık ve klan sıralaması seni bekliyor.`,
    en: `You reached level ${CLAN_UNLOCK_LEVEL}. You can now join a clan or found your own: clan chat, the weekly chest and the clan ranking are waiting.`,
    de: `Du hast Level ${CLAN_UNLOCK_LEVEL} erreicht. Jetzt kannst du einem Clan beitreten oder deinen eigenen gründen: Clan-Chat, Wochentruhe und Clan-Rangliste warten.`,
    es: `Llegaste al nivel ${CLAN_UNLOCK_LEVEL}. Ya puedes unirte a un clan o fundar el tuyo: chat del clan, cofre semanal y clasificación de clanes.`,
    it: `Hai raggiunto il livello ${CLAN_UNLOCK_LEVEL}. Ora puoi unirti a un clan o fondarne uno: chat del clan, forziere settimanale e classifica dei clan.`,
    ru: `Ты достиг ${CLAN_UNLOCK_LEVEL} уровня. Теперь можно вступить в клан или основать свой: чат клана, недельный сундук и рейтинг кланов.`,
  },
};

const parseText = (s: string): LocalText => {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' ? v : { tr: String(s) };
  } catch {
    return { tr: s };
  }
};
const localText = (v: unknown, max: number): LocalText => {
  const out: LocalText = {};
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, t] of Object.entries(v)) if (/^[a-z]{2}(-[A-Z]{2})?$/.test(k) && typeof t === 'string' && t.trim()) out[k] = t.trim().slice(0, max);
  }
  return out;
};
/** Only in-app routes ("/market", "/oyun/jigsaw?x=1"), never outside links. */
const route = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  if (!/^\/[a-zA-Z0-9/_\-?=&.]*$/.test(s) || s.startsWith('//')) throw new BadRequestException('Bağlantı uygulama içi bir yol olmalı (ör. /market).');
  return s.slice(0, 120);
};

/**
 * Bell notifications: short messages to one player, some players or everyone, plus one per
 * running campaign. Unlike the mail box (Duyurular) they carry no gifts; opening the bell reads them.
 */
@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  /** Running campaigns get their notification the first time anyone asks. */
  private async syncCampaigns(): Promise<void> {
    const now = new Date();
    const running = await this.prisma.campaign.findMany({
      where: { active: true, startsAt: { lte: now }, endsAt: { gt: now }, notification: null },
      select: { id: true, title: true, body: true, ctaRoute: true, startsAt: true, endsAt: true },
    });
    for (const c of running) {
      await this.prisma.notification
        .create({
          data: { kind: 'campaign', campaignId: c.id, title: c.title, body: c.body, route: c.ctaRoute, createdAt: c.startsAt, expiresAt: c.endsAt },
        })
        // Two requests at once: the unique campaignId keeps it to one.
        .catch(() => undefined);
    }
  }

  /** A player who has reached the clan level (and has no clan yet) is told once that clans are open. */
  private async syncUnlocks(userId: number): Promise<void> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { xp: true, clanMember: { select: { clanId: true } } } });
    if (!u || u.clanMember || levelInfo(u.xp).level < CLAN_UNLOCK_LEVEL || ruleFor(CLAN_UNLOCK_NOTE.kind).keep === 'off') return;
    const sent = await this.prisma.notification.findFirst({ where: { userId, kind: CLAN_UNLOCK_NOTE.kind }, select: { id: true } });
    if (sent) return;
    await this.prisma.notification.create({
      data: { userId, kind: CLAN_UNLOCK_NOTE.kind, title: JSON.stringify(CLAN_UNLOCK_NOTE.title), body: JSON.stringify(CLAN_UNLOCK_NOTE.body), route: CLAN_UNLOCK_NOTE.route },
    });
  }

  async list(userId: number) {
    await this.syncCampaigns();
    await this.syncUnlocks(userId);
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true, clanMember: { select: { clanId: true } } } });
    const now = new Date();
    const rows = await this.prisma.notification.findMany({
      where: {
        // Personal ones, broadcasts sent after sign-up, and every running campaign.
        OR: [{ userId }, { userId: null, createdAt: { gte: me.createdAt } }, { userId: null, kind: 'campaign' }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
        // A switched-off campaign takes its notification away too.
        NOT: { campaign: { active: false } },
      },
      include: { reads: { where: { userId }, select: { readAt: true, hidden: true } } },
      orderBy: { createdAt: 'desc' },
      take: LIST_MAX,
    });
    // The panel's rules: a kind can be hidden, kept forever, kept until its condition is met,
    // or dropped some days after it was read. The player's own rows are deleted for good.
    const nowMs = now.getTime();
    const drop: number[] = [];
    const kept = rows.filter((n) => {
      // Deleted by the player (notifications sent to everyone keep a hidden mark).
      if (n.reads[0]?.hidden) return false;
      const rule = ruleFor(n.kind);
      let gone = false;
      if (rule.keep === 'off') gone = true;
      else if (rule.keep === 'until') gone = n.kind === 'clan_unlock' && !!me.clanMember;
      else if (rule.keep === 'days') {
        const readAt = n.reads[0]?.readAt?.getTime();
        gone = readAt !== undefined && nowMs - readAt > rule.days * DAY_MS;
      }
      // "Klanlar açıldı" stays as a hidden row: it marks the note as sent, so it is never sent again.
      if (gone && n.userId === userId && rule.keep !== 'off' && n.kind !== CLAN_UNLOCK_NOTE.kind) drop.push(n.id);
      return !gone;
    });
    if (drop.length) await this.prisma.notification.deleteMany({ where: { id: { in: drop }, userId } });
    const items = kept.map((n) => ({
      id: n.id,
      kind: n.kind,
      title: parseText(n.title),
      body: parseText(n.body),
      route: n.route,
      createdAt: n.createdAt.getTime(),
      read: n.reads.length > 0,
      dismissible: n.dismissible,
    }));
    return { items, unread: items.filter((i) => !i.read).length, emailReminder: ruleFor('email').keep !== 'off' };
  }

  /** Opening the bell: everything listed counts as read. */
  async readAll(userId: number) {
    const { items } = await this.list(userId);
    const ids = items.filter((i) => !i.read).map((i) => i.id);
    if (ids.length) await this.prisma.notificationRead.createMany({ data: ids.map((notificationId) => ({ notificationId, userId })), skipDuplicates: true });
    return this.list(userId);
  }

  /** The player deletes one notification from the bell (not the ones the team marked as compulsory). */
  async dismiss(userId: number, id: number) {
    const n = await this.prisma.notification.findUnique({ where: { id }, select: { id: true, userId: true, kind: true, dismissible: true } });
    if (!n || (n.userId !== null && n.userId !== userId)) throw new NotFoundException('Bildirim bulunamadı.');
    if (!n.dismissible) throw new BadRequestException('Bu bildirim silinemez.');
    await this.hide(userId, [n]);
    return this.list(userId);
  }

  /** "Tümünü sil": every deletable notification in the list goes. */
  async dismissAll(userId: number) {
    const { items } = await this.list(userId);
    const ids = items.filter((i) => i.dismissible).map((i) => i.id);
    if (ids.length) {
      const rows = await this.prisma.notification.findMany({ where: { id: { in: ids } }, select: { id: true, userId: true, kind: true } });
      await this.hide(userId, rows);
    }
    return this.list(userId);
  }

  /**
   * The player's own notifications are deleted for good; one sent to everyone, a campaign or
   * "Klanlar açıldı" (whose row marks it as sent) only gets a hidden mark for this player.
   */
  private async hide(userId: number, rows: { id: number; userId: number | null; kind: string }[]) {
    const own = rows.filter((n) => n.userId === userId && n.kind !== CLAN_UNLOCK_NOTE.kind).map((n) => n.id);
    const marks = rows.filter((n) => !own.includes(n.id)).map((n) => n.id);
    if (own.length) await this.prisma.notification.deleteMany({ where: { id: { in: own }, userId } });
    for (const notificationId of marks) {
      await this.prisma.notificationRead.upsert({
        where: { notificationId_userId: { notificationId, userId } },
        create: { notificationId, userId, hidden: true },
        update: { hidden: true },
      });
    }
  }

  // ------------------------------------------------------------ admin

  async adminList(page: number) {
    const where = { kind: 'admin' };
    const [total, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        include: { user: { select: { username: true } }, _count: { select: { reads: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
      }),
    ]);
    return {
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
      items: rows.map((n) => ({
        id: n.id,
        to: n.user?.username ?? null,
        title: parseText(n.title),
        body: parseText(n.body),
        route: n.route,
        sentBy: n.sentBy,
        createdAt: n.createdAt,
        expiresAt: n.expiresAt,
        read: n._count.reads,
        dismissible: n.dismissible,
      })),
    };
  }

  async send(admin: AdminUser, b: Json) {
    const title = localText(b.title, 80);
    const body = localText(b.body, 500);
    if (!title.tr) throw new BadRequestException('Türkçe başlık boş olamaz.');
    const days = Number(b.expiresDays ?? 0);
    if (!Number.isInteger(days) || days < 0 || days > 365) throw new BadRequestException('Geçerlilik 0-365 gün olmalı.');
    const base = {
      kind: 'admin',
      title: JSON.stringify(title),
      body: JSON.stringify(body),
      route: route(b.route),
      sentBy: admin.username,
      expiresAt: days ? new Date(Date.now() + days * DAY_MS) : null,
      // Compulsory ones stay in the bell until they expire or the team deletes them.
      dismissible: b.dismissible !== false,
    };
    let sent: number;
    if (b.audience === 'all') {
      await this.prisma.notification.create({ data: { ...base, userId: null } });
      sent = await this.prisma.user.count();
    } else {
      const names = (Array.isArray(b.usernames) ? b.usernames : String(b.usernames ?? '').split(/[,\n]/)).map((n) => String(n).trim()).filter(Boolean);
      const unique = [...new Set(names)].slice(0, 500);
      if (!unique.length) throw new BadRequestException('En az bir kullanıcı adı yaz.');
      const users = await this.prisma.user.findMany({ where: { username: { in: unique } }, select: { id: true, username: true } });
      const found = new Set(users.map((u) => u.username.toLowerCase()));
      const missing = unique.filter((n) => !found.has(n.toLowerCase()));
      if (missing.length) throw new BadRequestException(`Bulunamayan oyuncular: ${missing.slice(0, 10).join(', ')}`);
      await this.prisma.notification.createMany({ data: users.map((u) => ({ ...base, userId: u.id })) });
      sent = users.length;
    }
    await this.log(admin, 'notification.send', b.audience === 'all' ? 'herkes' : `${sent} oyuncu`, { title: title.tr, route: base.route, days, dismissible: base.dismissible });
    return { sent };
  }

  async remove(admin: AdminUser, id: number) {
    const n = await this.prisma.notification.findUnique({ where: { id } });
    if (!n || n.kind !== 'admin') throw new NotFoundException('Bildirim bulunamadı.');
    await this.prisma.notification.delete({ where: { id } });
    await this.log(admin, 'notification.delete', `#${id}`, { title: n.title });
    return { ok: true };
  }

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
}

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private svc: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.svc.list(user.id);
  }

  @Delete()
  dismissAll(@CurrentUser() user: AuthUser) {
    return this.svc.dismissAll(user.id);
  }

  @Delete(':id')
  dismiss(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.svc.dismiss(user.id, id);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: AuthUser) {
    return this.svc.readAll(user.id);
  }
}

@Controller('admin/notifications')
@UseGuards(AdminGuard)
export class NotificationsAdminController {
  constructor(private svc: NotificationsService) {}

  @Get()
  list(@Query('page') page = '1') {
    return this.svc.adminList(Number(page) || 1);
  }

  @Post()
  @HttpCode(200)
  send(@Req() req: AdminReq, @Body() b: Json) {
    return this.svc.send(req.admin, b);
  }

  @Delete(':id')
  remove(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(req.admin, id);
  }
}

@Module({
  controllers: [NotificationsController, NotificationsAdminController],
  providers: [NotificationsService, AdminGuard],
})
export class NotificationsModule {}
