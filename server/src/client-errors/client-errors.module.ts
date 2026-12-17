import { createHash } from 'node:crypto';
import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AdminGuard } from '../admin/admin.guard';
import { AuthUser, OptionalAuthGuard } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';

type Json = Record<string, unknown>;
/** Rows kept: the oldest go once there are more (a flood can't fill the disk). */
const KEEP = 500;

const cut = (v: unknown, n: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

/** "Hatalar": errors players' browsers and phones report, grouped by fingerprint. */
@Injectable()
export class ClientErrorsService {
  constructor(private prisma: PrismaService) {}

  async report(b: Json, userId: number | null): Promise<void> {
    const message = cut(b.message, 500);
    if (!message) return;
    const stack = cut(b.stack, 4000);
    const platform = b.platform === 'android' ? 'android' : 'web';
    // Same message from the same place = same bug; numbers (ids, sizes) don't split it.
    const firstLine = (stack ?? '').split('\n').find((l) => /\S/.test(l) && !l.includes(message)) ?? '';
    const key = (message + '|' + firstLine).replace(/\d+/g, '#').replace(/\?[^\s)]*/g, '');
    const fingerprint = createHash('sha256').update(key).digest('hex');
    const url = cut(b.url, 255);
    const userAgent = cut(b.userAgent, 255);
    await this.prisma.clientError.upsert({
      where: { fingerprint },
      create: { fingerprint, message, stack, url, platform, userAgent, userId },
      update: { count: { increment: 1 }, lastAt: new Date(), url, platform, userAgent, userId, stack },
    });
    const total = await this.prisma.clientError.count();
    if (total > KEEP) {
      const old = await this.prisma.clientError.findMany({ orderBy: { lastAt: 'asc' }, take: total - KEEP, select: { id: true } });
      await this.prisma.clientError.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    }
  }

  list() {
    return this.prisma.clientError.findMany({ orderBy: { lastAt: 'desc' }, take: 200 });
  }

  async remove(id: number | null) {
    await this.prisma.clientError.deleteMany({ where: id === null ? {} : { id } });
    return { ok: true };
  }
}

@Controller('client-errors')
export class ClientErrorsController {
  constructor(private errors: ClientErrorsService) {}

  /** Anyone may report (also before sign-in); the limit keeps a broken page from flooding. */
  @Post()
  @HttpCode(204)
  @UseGuards(OptionalAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 10 * 60_000 } })
  async report(@Body() b: Json, @Req() req: { user?: AuthUser }) {
    await this.errors.report(b ?? {}, req.user?.id ?? null);
  }
}

@Controller('admin/client-errors')
@UseGuards(AdminGuard)
export class ClientErrorsAdminController {
  constructor(private errors: ClientErrorsService) {}

  @Get()
  list() {
    return this.errors.list();
  }

  @Delete()
  clear() {
    return this.errors.remove(null);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.errors.remove(id);
  }
}

@Module({
  controllers: [ClientErrorsController, ClientErrorsAdminController],
  providers: [ClientErrorsService, AdminGuard, OptionalAuthGuard],
})
export class ClientErrorsModule {}
