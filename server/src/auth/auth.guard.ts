import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { BANNED } from '../live/live-config';
import { SESSION_REPLACED, SessionService } from './session.service';

export interface AuthUser {
  id: number;
  username: string;
}

async function readUser(sessions: SessionService, header: unknown): Promise<AuthUser | 'replaced' | null> {
  const [type, token] = String(header ?? '').split(' ');
  if (type !== 'Bearer' || !token) return null;
  const payload = await sessions.verify(token);
  if (!payload || payload === 'replaced') return payload;
  return { id: payload.sub, username: payload.username };
}

/** Requires a valid bearer token. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    if (!req.headers.authorization) throw new UnauthorizedException('Giriş yapmanız gerekiyor.');
    const user = await readUser(this.sessions, req.headers.authorization);
    if (user === 'replaced') throw new UnauthorizedException(SESSION_REPLACED);
    if (!user) throw new UnauthorizedException('Oturum süresi doldu, tekrar giriş yapın.');
    if (BANNED.has(user.id)) throw new ForbiddenException('Hesabın askıya alındı.');
    req.user = user;
    return true;
  }
}

/** Reads the token when present, but lets guests through (req.user stays undefined). */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const user = await readUser(this.sessions, req.headers.authorization);
    req.user = user && user !== 'replaced' ? user : undefined;
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
