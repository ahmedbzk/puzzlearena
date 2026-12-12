import { BANNED } from '../live/live-config';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { AttackKind, QueueKind, SoloKind, Variant } from './arena.config';
import { ArenaError, ArenaService, ArenaUser } from './arena.service';
import { PlayStats } from './room';
import { SESSION_REPLACED, SessionService, dropOlderSockets } from '../auth/session.service';

function allowedOrigins(): string[] {
  return (process.env.CLIENT_ORIGIN ?? 'http://localhost:4300').split(',').map((o) => o.trim());
}

type Ack = { ok: true; [key: string]: unknown } | { ok: false; error: string };

/**
 * Realtime arena on the "/arena" namespace. The client authenticates with its
 * JWT in `auth.token`; every request answers through the socket.io ack callback.
 */
@WebSocketGateway({
  namespace: '/arena',
  cors: {
    origin: (origin: string | undefined, cb: (e: Error | null, ok?: boolean) => void) =>
      cb(null, !origin || allowedOrigins().includes(origin)),
  },
})
export class ArenaGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  constructor(
    private arena: ArenaService,
    private sessions: SessionService,
    private prisma: PrismaService,
    private chat: ChatGateway,
  ) {}

  afterInit(io: Namespace): void {
    this.arena.attach(io);
    // Signed in on another device: this one's sockets go (its match can be resumed there).
    this.sessions.replaced.subscribe(({ userId, sid }) => dropOlderSockets(io, 'arena', userId, sid));
  }

  /**
   * Authentication is async (JWT + database), but a reconnecting client flushes its
   * buffered moves the moment the socket opens. So the lookup is stored as a promise
   * (set synchronously, before Nest binds the message handlers) and every handler
   * awaits it: early events wait for the user instead of being dropped.
   */
  handleConnection(socket: Socket): Promise<void> {
    const auth = this.authenticate(socket);
    socket.data.auth = auth;
    return auth.then(() => undefined);
  }

  private async authenticate(socket: Socket): Promise<ArenaUser | null> {
    const token = String(socket.handshake.auth?.token ?? '');
    try {
      const payload = await this.sessions.verify(token);
      if (payload === 'replaced') {
        socket.emit('arena:error', { message: SESSION_REPLACED });
        socket.disconnect(true);
        return null;
      }
      if (!payload) throw new Error('bad token');
      socket.data.sid = payload.sid;
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, username: true, avatar: true },
      });
      if (!user || BANNED.has(user.id)) throw new Error('no user');
      const arenaUser: ArenaUser = { id: user.id, name: user.username, avatar: user.avatar };
      socket.data.user = arenaUser;
      void socket.join('u:' + user.id);
      socket.emit('arena:ready', { userId: user.id });
      return arenaUser;
    } catch {
      socket.emit('arena:error', { message: 'Oturum geçersiz, tekrar giriş yap.' });
      socket.disconnect(true);
      return null;
    }
  }

  handleDisconnect(socket: Socket): void {
    const user = socket.data.user as ArenaUser | undefined;
    if (user) this.arena.disconnected(user.id, socket.id);
  }

  /**
   * The socket's user once authentication is done (null: not signed in). A user banned
   * while connected is taken out of the arena and disconnected here.
   */
  private async user(s: Socket): Promise<ArenaUser | null> {
    const user = ((s.data.user as ArenaUser | undefined) ?? (await (s.data.auth as Promise<ArenaUser | null> | undefined))) || null;
    if (!user || !s.connected) return null;
    if (BANNED.has(user.id)) {
      this.arena.dropBanned(s, user.id);
      return null;
    }
    return user;
  }

  @SubscribeMessage('queue:join')
  queueJoin(
    @ConnectedSocket() s: Socket,
    @MessageBody() b: { game?: string; kind?: QueueKind; mode?: number; variant?: Variant; players?: number },
  ) {
    return this.run(s, (u) =>
      this.arena.joinQueue(u, s.id, String(b?.game ?? 'jigsaw'), b?.kind as QueueKind, b?.mode ?? null, b?.variant ?? 'classic', b?.players),
    );
  }

  /** Hızlı Oyun with several games: waits in each queue, the first match wins. */
  @SubscribeMessage('queue:joinMany')
  queueJoinMany(@ConnectedSocket() s: Socket, @MessageBody() b: { entries?: unknown }) {
    return this.run(s, (u) => this.arena.joinQueues(u, s.id, b?.entries));
  }

  @SubscribeMessage('room:create')
  roomCreate(@ConnectedSocket() s: Socket, @MessageBody() b: { game?: string; settings?: Record<string, unknown>; password?: string }) {
    return this.run(s, (u) => this.arena.createRoom(u, s.id, String(b?.game ?? 'jigsaw'), b?.settings ?? {}, b?.password));
  }

  @SubscribeMessage('room:picture')
  roomPicture(@ConnectedSocket() s: Socket, @MessageBody() b: { data?: unknown }) {
    return this.run(s, (u) => this.arena.setPicture(u.id, b?.data));
  }

  @SubscribeMessage('room:pictureGet')
  roomPictureGet(@ConnectedSocket() s: Socket) {
    return this.run(s, (u) => this.arena.getPicture(u.id));
  }

  @SubscribeMessage('room:password')
  roomPassword(@ConnectedSocket() s: Socket, @MessageBody() b: { password?: string }) {
    return this.run(s, (u) => this.arena.setPassword(u.id, b?.password));
  }

  /** Post the room to the global chat as a joinable card. */
  @SubscribeMessage('room:share')
  roomShare(@ConnectedSocket() s: Socket) {
    return this.run(s, async (u) => {
      const info = this.arena.shareInfo(u.id);
      try {
        await this.chat.postRoomShare(u, info);
      } catch (e) {
        throw new ArenaError(e instanceof Error ? e.message : 'Paylaşılamadı.');
      }
      return {};
    });
  }

  /** Round-trip check for the connection indicator. */
  @SubscribeMessage('ping:rtt')
  ping() {
    return { ok: true };
  }

  @SubscribeMessage('room:rematch')
  roomRematch(@ConnectedSocket() s: Socket) {
    return this.run(s, (u) => this.arena.rematch(u, s.id));
  }

  @SubscribeMessage('room:join')
  roomJoin(@ConnectedSocket() s: Socket, @MessageBody() b: { code?: string; password?: string }) {
    return this.run(s, (u) => this.arena.joinRoom(u, s.id, String(b?.code ?? ''), b?.password));
  }

  @SubscribeMessage('room:update')
  roomUpdate(@ConnectedSocket() s: Socket, @MessageBody() b: { settings?: Record<string, unknown> }) {
    return this.run(s, (u) => this.arena.updateRoom(u.id, b?.settings ?? {}));
  }

  @SubscribeMessage('room:start')
  roomStart(@ConnectedSocket() s: Socket, @MessageBody() b: { fillBots?: boolean }) {
    return this.run(s, (u) => this.arena.startRoom(u.id, !!b?.fillBots));
  }

  @SubscribeMessage('room:ready')
  roomReady(@ConnectedSocket() s: Socket, @MessageBody() b: { ready?: boolean }) {
    return this.run(s, (u) => this.arena.setReady(u.id, !!b?.ready));
  }

  @SubscribeMessage('room:bot')
  roomBot(@ConnectedSocket() s: Socket, @MessageBody() b: { level?: string }) {
    return this.run(s, (u) => this.arena.addBot(u.id, b?.level));
  }

  /** Takım maçı lobby: { team } moves you; the host may pass { id, team } for another player or a bot. */
  @SubscribeMessage('room:team')
  roomTeam(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: string; team?: number }) {
    return this.run(s, (u) => this.arena.setTeam(u.id, b?.id, b?.team));
  }

  @SubscribeMessage('room:botLevel')
  roomBotLevel(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: string; level?: string }) {
    return this.run(s, (u) => this.arena.setBotLevel(u.id, String(b?.id ?? ''), String(b?.level ?? '')));
  }

  @SubscribeMessage('room:kick')
  roomKick(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: string }) {
    return this.run(s, (u) => this.arena.kick(u.id, String(b?.id ?? '')));
  }

  @SubscribeMessage('solo:start')
  soloStart(@ConnectedSocket() s: Socket, @MessageBody() b: { game?: string; kind?: SoloKind; variant?: Variant }) {
    return this.run(s, (u) =>
      this.arena.startSolo(u, s.id, String(b?.game ?? 'jigsaw'), b?.kind as SoloKind, b?.variant ?? 'classic'),
    );
  }

  @SubscribeMessage('arena:leave')
  leave(@ConnectedSocket() s: Socket) {
    return this.run(s, (u) => this.arena.leave(u.id));
  }

  @SubscribeMessage('arena:status')
  status(@ConnectedSocket() s: Socket) {
    return this.run(s, (u) => this.arena.pendingMatch(u.id));
  }

  @SubscribeMessage('arena:resume')
  resume(@ConnectedSocket() s: Socket) {
    return this.run(s, (u) => this.arena.resume(u.id, s.id));
  }

  @SubscribeMessage('play:link')
  async link(@ConnectedSocket() s: Socket, @MessageBody() b: { a?: number; b?: number }) {
    const u = await this.user(s);
    if (u) this.arena.link(u.id, Number(b?.a), Number(b?.b));
  }

  /** Memory: turn a card up; the ack carries its face (the deck stays on the server). */
  @SubscribeMessage('play:flip')
  flip(@ConnectedSocket() s: Socket, @MessageBody() b: { card?: number }) {
    return this.run(s, (u) => this.arena.flip(u.id, Number(b?.card)));
  }

  /** The player's own moves, relayed to anyone watching their board. */
  @SubscribeMessage('play:actions')
  async actions(@ConnectedSocket() s: Socket, @MessageBody() b: { items?: unknown }) {
    const u = await this.user(s);
    if (u) this.arena.actions(u.id, b?.items);
  }

  @SubscribeMessage('spec:watch')
  watch(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: string }) {
    return this.run(s, (u) => this.arena.watch(u.id, s.id, String(b?.id ?? '')));
  }

  @SubscribeMessage('spec:stop')
  async unwatch(@ConnectedSocket() s: Socket) {
    const u = await this.user(s);
    if (u) this.arena.unwatch(u.id, s.id);
  }

  @SubscribeMessage('play:stats')
  async stats(@ConnectedSocket() s: Socket, @MessageBody() b: PlayStats) {
    const u = await this.user(s);
    if (u && b) this.arena.playStats(u.id, b);
  }

  @SubscribeMessage('play:attack')
  attack(@ConnectedSocket() s: Socket, @MessageBody() b: { kind?: AttackKind }) {
    return this.run(s, (u) => this.arena.attack(u.id, b?.kind as AttackKind));
  }

  @SubscribeMessage('room:say')
  say(@ConnectedSocket() s: Socket, @MessageBody() b: { text?: string }) {
    return this.run(s, (u) => this.arena.say(u.id, String(b?.text ?? '')));
  }

  @SubscribeMessage('play:emote')
  async emote(@ConnectedSocket() s: Socket, @MessageBody() b: { emoji?: string }) {
    const u = await this.user(s);
    if (u) this.arena.emote(u.id, String(b?.emoji ?? ''));
  }

  /** Runs a request and turns errors into a readable ack. */
  private async run(s: Socket, fn: (u: ArenaUser) => unknown): Promise<Ack> {
    const user = await this.user(s);
    if (!user) return { ok: false, error: 'Bağlantı hazır değil, tekrar dene.' };
    try {
      const result = await fn(user);
      return { ok: true, ...(result && typeof result === 'object' ? (result as object) : {}) };
    } catch (e) {
      if (e instanceof ArenaError) return { ok: false, error: e.message, ...(e.code ? { code: e.code } : {}) };
      console.error(e);
      return { ok: false, error: 'Beklenmeyen bir hata oluştu.' };
    }
  }
}
