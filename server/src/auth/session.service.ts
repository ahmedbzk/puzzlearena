import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { Subject } from 'rxjs';
import type { Namespace } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';

/** What a signed-in token carries. */
export interface TokenPayload {
  sub: number;
  username: string;
  /** Sign-in id; tokens from before single sessions have none. */
  sid?: string;
}

/** The server's answer when the account was signed in on another device (client matches it). */
export const SESSION_REPLACED = 'Hesabına başka bir cihazdan giriş yapıldı.';

/**
 * One signed-in device per account: every sign-in gets a fresh id, stored on the user and in
 * the token. A token whose id is not the latest is refused, and open sockets of the older
 * session are closed (gateways listen to `replaced`).
 */
@Injectable()
export class SessionService {
  /** Latest sign-in id per user (null: none yet, so tokens without an id are still fine). */
  private readonly current = new Map<number, string | null>();
  /** A newer sign-in happened: sockets of other sessions of this user must go. */
  readonly replaced = new Subject<{ userId: number; sid: string }>();

  constructor(
    private jwt: JwtService,
    private prisma: PrismaService,
  ) {}

  /** A new sign-in: ends every other session of this user. */
  async start(userId: number, username: string): Promise<string> {
    const sid = randomUUID();
    await this.prisma.user.update({ where: { id: userId }, data: { sessionId: sid } });
    this.current.set(userId, sid);
    this.replaced.next({ userId, sid });
    return this.jwt.signAsync({ sub: userId, username, sid } satisfies TokenPayload);
  }

  /** The token's payload when it is valid and still the latest session. */
  async verify(token: string): Promise<TokenPayload | 'replaced' | null> {
    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token);
    } catch {
      return null;
    }
    return (await this.isLatest(payload)) ? payload : 'replaced';
  }

  async isLatest(payload: TokenPayload): Promise<boolean> {
    let latest = this.current.get(payload.sub);
    if (latest === undefined) {
      const row = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { sessionId: true } });
      latest = row?.sessionId ?? null;
      this.current.set(payload.sub, latest);
    }
    return latest === null || payload.sid === latest;
  }
}

/**
 * Closes the user's sockets in this namespace that belong to an older session, telling the
 * client why first (`<prefix>:error` with SESSION_REPLACED, as when such a socket connects).
 */
export function dropOlderSockets(io: Namespace, prefix: string, userId: number, sid: string): void {
  for (const id of io.adapter.rooms.get('u:' + userId) ?? []) {
    const socket = io.sockets.get(id);
    if (!socket || socket.data.sid === sid) continue;
    socket.emit(prefix + ':error', { message: SESSION_REPLACED });
    // Only this namespace: the client's sockets share one connection, and closing it would
    // drop the other namespace's notice before it is sent.
    socket.disconnect();
  }
}
