import { Throttle } from '@nestjs/throttler';
import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AdminGuard, AdminUser } from '../admin/admin.guard';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';

type Json = Record<string, unknown>;
type AdminReq = { admin: AdminUser };

export const SUPPORT_CATEGORIES = ['bug', 'account', 'payment', 'suggestion', 'other'] as const;
export const SUPPORT_MIN = 10;
export const SUPPORT_MAX = 1000;
/** A player can have this many unsolved conversations at once (stops spam, the team answers them in order). */
export const SUPPORT_OPEN_LIMIT = 3;
const PAGE = 30;
/** Messages in one conversation (after the first). */
const THREAD_MAX = 60;

const CATEGORY_TR: Record<string, string> = { bug: 'Hata', account: 'Hesap', payment: 'Ödeme', suggestion: 'Öneri', other: 'Diğer' };

/** "Destek": a conversation between a player and the team; it stays open until the team (or the player) marks it solved. */
@Injectable()
export class SupportService {
  constructor(private prisma: PrismaService) {}

  private cleanText(raw: unknown, min: number): string {
    const text = String(raw ?? '').trim();
    if (text.length < min) throw new BadRequestException(min > 1 ? `Sorununu biraz daha anlat (en az ${min} karakter).` : 'Mesaj boş olamaz.');
    if (text.length > SUPPORT_MAX) throw new BadRequestException(`Mesaj en fazla ${SUPPORT_MAX} karakter olabilir.`);
    return text;
  }

  async create(userId: number, b: Json) {
    const category = String(b.category ?? '');
    if (!(SUPPORT_CATEGORIES as readonly string[]).includes(category)) throw new BadRequestException('Bir konu seç.');
    const message = this.cleanText(b.message, SUPPORT_MIN);
    const open = await this.prisma.supportTicket.count({ where: { userId, status: { in: ['open', 'answered'] } } });
    if (open >= SUPPORT_OPEN_LIMIT) throw new BadRequestException('Açık destek konuşmaların var. Yeni bir konu açmak yerine mevcut konuşmaya yazabilirsin.');
    const device = typeof b.device === 'string' ? b.device.slice(0, 255) : null;
    const t = await this.prisma.supportTicket.create({ data: { userId, category, message, device }, include: { messages: true } });
    return { ticket: this.view(t) };
  }

  async mine(userId: number) {
    const rows = await this.prisma.supportTicket.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    return { tickets: rows.map((t) => this.view(t)), openLimit: SUPPORT_OPEN_LIMIT };
  }

  /** The player writes again in the same conversation (it goes back to the team's open list). */
  async userReply(userId: number, id: number, raw: unknown) {
    const text = this.cleanText(raw, 1);
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, select: { userId: true, status: true } });
    if (!t || t.userId !== userId) throw new NotFoundException('Destek mesajı bulunamadı.');
    if (t.status === 'closed') throw new BadRequestException('Bu konuşma çözüldü olarak kapatıldı. Sorun sürüyorsa yeni bir mesaj gönder.');
    const count = await this.prisma.supportMessage.count({ where: { ticketId: id } });
    if (count >= THREAD_MAX) throw new BadRequestException('Bu konuşma çok uzadı. Lütfen yeni bir mesaj gönder.');
    await this.prisma.$transaction([
      this.prisma.supportMessage.create({ data: { ticketId: id, sender: 'user', text } }),
      this.prisma.supportTicket.update({ where: { id }, data: { status: 'open' } }),
    ]);
    return this.one(id);
  }

  /** The player says the problem is solved. */
  async userClose(userId: number, id: number) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, select: { userId: true } });
    if (!t || t.userId !== userId) throw new NotFoundException('Destek mesajı bulunamadı.');
    await this.prisma.supportTicket.update({ where: { id }, data: { status: 'closed' } });
    return this.one(id);
  }

  private async one(id: number) {
    const t = await this.prisma.supportTicket.findUniqueOrThrow({ where: { id }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    return { ticket: this.view(t) };
  }

  private view(t: {
    id: number;
    category: string;
    message: string;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    messages: { id: number; sender: string; text: string; createdAt: Date }[];
  }) {
    return {
      id: t.id,
      category: t.category,
      message: t.message,
      status: t.status,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      messages: t.messages.map((m) => ({ id: m.id, from: m.sender, text: m.text, createdAt: m.createdAt })),
    };
  }

  // ------------------------------------------------------------ admin

  async list(status: string, page: number) {
    const where = status === 'all' ? {} : status === 'done' ? { status: 'closed' } : status === 'answered' ? { status: 'answered' } : { status: 'open' };
    const [total, open, answered, rows] = await Promise.all([
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.count({ where: { status: 'open' } }),
      this.prisma.supportTicket.count({ where: { status: 'answered' } }),
      this.prisma.supportTicket.findMany({
        where,
        orderBy: { updatedAt: status === 'open' ? 'asc' : 'desc' },
        skip: (page - 1) * PAGE,
        take: PAGE,
        include: {
          user: { select: { id: true, username: true, avatar: true, bannedAt: true } },
          messages: { orderBy: { createdAt: 'asc' } },
        },
      }),
    ]);
    return { total, open, answered, pages: Math.max(1, Math.ceil(total / PAGE)), tickets: rows };
  }

  openCount() {
    return this.prisma.supportTicket.count({ where: { status: 'open' } }).then((open) => ({ open }));
  }

  /** The team answers: the conversation stays open, waiting for the player, until someone marks it solved. */
  async reply(admin: AdminUser, id: number, raw: unknown, closeAfter = false) {
    const text = this.cleanText(raw, 1);
    const t = await this.prisma.supportTicket.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('Destek mesajı bulunamadı.');
    const short = text.length > 140 ? text.slice(0, 137) + '…' : text;
    await this.prisma.$transaction([
      this.prisma.supportMessage.create({ data: { ticketId: id, sender: 'team', author: admin.username, text } }),
      this.prisma.supportTicket.update({ where: { id }, data: { status: closeAfter ? 'closed' : 'answered', handledBy: admin.username, handledAt: new Date() } }),
      this.prisma.notification.create({
        data: {
          userId: t.userId,
          kind: 'support',
          title: JSON.stringify({ tr: '💬 Destek ekibi yanıt verdi', en: '💬 Support replied' }),
          body: JSON.stringify({ tr: short, en: short }),
          route: '/?modal=support',
          sentBy: admin.username,
        },
      }),
      this.log(admin, 'support.reply', `#${id}`, { userId: t.userId, category: CATEGORY_TR[t.category] ?? t.category, closed: closeAfter }),
    ]);
    return { ok: true };
  }

  async close(admin: AdminUser, id: number) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, select: { id: true } });
    if (!t) throw new NotFoundException('Destek mesajı bulunamadı.');
    await this.prisma.$transaction([
      this.prisma.supportTicket.update({ where: { id }, data: { status: 'closed', handledBy: admin.username, handledAt: new Date() } }),
      this.log(admin, 'support.close', `#${id}`),
    ]);
    return { ok: true };
  }

  async reopen(admin: AdminUser, id: number) {
    const t = await this.prisma.supportTicket.findUnique({ where: { id }, select: { id: true } });
    if (!t) throw new NotFoundException('Destek mesajı bulunamadı.');
    await this.prisma.$transaction([
      this.prisma.supportTicket.update({ where: { id }, data: { status: 'open' } }),
      this.log(admin, 'support.reopen', `#${id}`),
    ]);
    return { ok: true };
  }

  private log(admin: AdminUser, action: string, target: string, detail?: unknown) {
    return this.prisma.adminLog.create({
      data: { adminId: admin.id, adminName: admin.username, action, target, detail: detail === undefined ? null : JSON.stringify(detail) },
    });
  }
}

@Controller('support')
@UseGuards(AuthGuard)
export class SupportController {
  constructor(private support: SupportService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.support.mine(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 10 * 60_000 } })
  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: AuthUser, @Body() body: Json) {
    return this.support.create(user.id, body);
  }

  @Throttle({ default: { limit: 20, ttl: 10 * 60_000 } })
  @Post(':id/reply')
  @HttpCode(200)
  reply(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.support.userReply(user.id, id, b.text);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.support.userClose(user.id, id);
  }
}

@Controller('admin/support')
@UseGuards(AdminGuard)
export class SupportAdminController {
  constructor(private support: SupportService) {}

  @Get()
  list(@Query('status') status = 'open', @Query('page') page = '1') {
    return this.support.list(String(status), Math.max(1, Number(page) || 1));
  }

  @Get('count')
  count() {
    return this.support.openCount();
  }

  @Post(':id/reply')
  @HttpCode(200)
  reply(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number, @Body() b: Json) {
    return this.support.reply(req.admin, id, b.text, b.close === true);
  }

  @Post(':id/close')
  @HttpCode(200)
  close(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.support.close(req.admin, id);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  reopen(@Req() req: AdminReq, @Param('id', ParseIntPipe) id: number) {
    return this.support.reopen(req.admin, id);
  }
}

@Module({
  controllers: [SupportController, SupportAdminController],
  providers: [SupportService, AdminGuard],
})
export class SupportModule {}
