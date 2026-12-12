import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { SESSION_REPLACED, SessionService } from '../auth/session.service';
import { PrismaService } from '../prisma/prisma.service';
import { isOwnerName } from './owner';

export interface AdminUser {
  id: number;
  username: string;
  /** Main admin (ADMIN_USERNAMES): the only one who can manage other admins. */
  owner: boolean;
}

/**
 * Admin panel only. The role is read from the database on every request (not from the
 * token), so taking the role away works at once.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private sessions: SessionService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const [type, token] = String(req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException('Giriş yapmanız gerekiyor.');
    const payload = await this.sessions.verify(token);
    if (payload === 'replaced') throw new UnauthorizedException(SESSION_REPLACED);
    if (!payload) throw new UnauthorizedException('Oturum süresi doldu, tekrar giriş yapın.');
    const id = payload.sub;
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true, username: true, role: true, bannedAt: true } });
    if (!user || user.role !== 'admin' || user.bannedAt) throw new ForbiddenException('Bu alan sadece yöneticiler için.');
    req.admin = { id: user.id, username: user.username, owner: isOwnerName(user.username) } satisfies AdminUser;
    return true;
  }
}
