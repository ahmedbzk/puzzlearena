import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import { BANNED } from '../live/live-config';
import { JwtService } from '@nestjs/jwt';

export interface AuthUser {
  id: number;
  username: string;
}

async function readUser(jwt: JwtService, header: unknown): Promise<AuthUser | null> {
  const [type, token] = String(header ?? '').split(' ');
  if (type !== 'Bearer' || !token) return null;
  try {
    const payload = await jwt.verifyAsync<{ sub: number; username: string }>(token);
    return { id: payload.sub, username: payload.username };
  } catch {
    return null;
  }
}

/** Requires a valid bearer token. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    if (!req.headers.authorization) throw new UnauthorizedException('Giriş yapmanız gerekiyor.');
    const user = await readUser(this.jwt, req.headers.authorization);
    if (!user) throw new UnauthorizedException('Oturum süresi doldu, tekrar giriş yapın.');
    if (BANNED.has(user.id)) throw new ForbiddenException('Hesabın askıya alındı.');
    req.user = user;
    return true;
  }
}

/** Reads the token when present, but lets guests through (req.user stays undefined). */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    req.user = (await readUser(this.jwt, req.headers.authorization)) ?? undefined;
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
