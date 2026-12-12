import { BANNED } from '../live/live-config';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { blockedBetween } from '../community/social-rules';
import { cleanChat } from './profanity';
import { CLAN_CHAT_KEEP } from '../clans/clan-rules';
import { SESSION_REPLACED, SessionService, dropOlderSockets } from '../auth/session.service';

export interface ClanLine {
  id: number;
  userId: number | null;
  name: string;
  avatar: string;
  text: string;
  /** chat, or a system line: join | leave | kick | promote | demote | leader */
  kind: string;
  at: number;
}

function allowedOrigins(): string[] {
  return (process.env.CLIENT_ORIGIN ?? 'http://localhost:4300').split(',').map((o) => o.trim());
}

interface ChatUser {
  id: number;
  name: string;
  avatar: string;
  role: string;
}

export interface GlobalMessage {
  id: number;
  userId: number;
  name: string;
  avatar: string;
  text: string;
  at: number;
  /** A private room shared as a joinable card. */
  room?: { code: string; game: string; party: string; locked: boolean; players: number; maxPlayers: number };
}

type Ack = { ok: true; [key: string]: unknown } | { ok: false; error: string };

const MAX_LEN = 200;
const GLOBAL_KEEP = 60;

/**
 * Lobby chat on "/chat": a global room (kept only in memory, last 60 lines) and private
 * messages between friends (stored, so they wait for an offline friend). Same JWT as the arena.
 */
@WebSocketGateway({
  namespace: '/chat',
  cors: {
    origin: (origin: string | undefined, cb: (e: Error | null, ok?: boolean) => void) =>
      cb(null, !origin || allowedOrigins().includes(origin)),
  },
})
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private io!: Namespace;
  private global: GlobalMessage[] = [];
  private nextId = 1;
  /** Recent send times per user (flood control). */
  private sends = new Map<number, number[]>();
  /** Mute end per user, re-read at most every 30 s. */
  private mutes = new Map<number, { until: number; checked: number }>();

  constructor(
    private sessions: SessionService,
    private prisma: PrismaService,
  ) {}

  afterInit(io: Namespace): void {
    this.io = io;
    this.sessions.replaced.subscribe(({ userId, sid }) => dropOlderSockets(io, 'chat', userId, sid));
  }

  handleConnection(socket: Socket): Promise<void> {
    const auth = this.authenticate(socket);
    socket.data.auth = auth;
    return auth.then(() => undefined);
  }

  private async authenticate(socket: Socket): Promise<ChatUser | null> {
    try {
      const payload = await this.sessions.verify(String(socket.handshake.auth?.token ?? ''));
      if (payload === 'replaced') {
        socket.emit('chat:error', { message: SESSION_REPLACED });
        socket.disconnect(true);
        return null;
      }
      if (!payload) throw new Error('bad token');
      socket.data.sid = payload.sid;
      const u = await this.prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, username: true, avatar: true, role: true } });
      if (!u || BANNED.has(u.id)) throw new Error('no user');
      const user: ChatUser = { id: u.id, name: u.username, avatar: u.avatar, role: u.role };
      socket.data.user = user;
      await socket.join(`u:${u.id}`);
      socket.emit('chat:ready', { userId: u.id });
      return user;
    } catch {
      socket.emit('chat:error', { message: 'Oturum geçersiz, tekrar giriş yap.' });
      socket.disconnect(true);
      return null;
    }
  }

  private async user(s: Socket): Promise<ChatUser | null> {
    const u = ((s.data.user as ChatUser | undefined) ?? (await (s.data.auth as Promise<ChatUser | null> | undefined))) || null;
    if (!u || !s.connected) return null;
    if (BANNED.has(u.id)) {
      s.emit('chat:error', { message: 'Hesabın askıya alındı.' });
      s.disconnect(true);
      return null;
    }
    return u;
  }

  private async run(s: Socket, fn: (u: ChatUser) => Promise<Record<string, unknown>> | Record<string, unknown>): Promise<Ack> {
    const u = await this.user(s);
    if (!u) return { ok: false, error: 'Oturum geçersiz, tekrar giriş yap.' };
    try {
      return { ok: true, ...(await fn(u)) };
    } catch (e) {
      return { ok: false, error: e instanceof ChatError ? e.message : 'Bir hata oluştu.' };
    }
  }

  // ------------------------------------------------------------ global room

  @SubscribeMessage('global:join')
  globalJoin(@ConnectedSocket() s: Socket) {
    return this.run(s, async () => {
      await s.join('global');
      return { messages: this.global };
    });
  }

  @SubscribeMessage('global:leave')
  globalLeave(@ConnectedSocket() s: Socket) {
    return this.run(s, async () => {
      await s.leave('global');
      return {};
    });
  }

  @SubscribeMessage('global:send')
  globalSend(@ConnectedSocket() s: Socket, @MessageBody() b: { text?: unknown }) {
    return this.run(s, async (u) => {
      const text = this.prepare(u, b?.text);
      await this.checkMute(u.id);
      const msg: GlobalMessage = { id: this.nextId++, userId: u.id, name: u.name, avatar: u.avatar, text, at: Date.now() };
      this.global.push(msg);
      if (this.global.length > GLOBAL_KEEP) this.global.shift();
      this.io.to('global').emit('global:message', msg);
      return { message: msg };
    });
  }

  /** The arena posts a shared private room into the global chat. */
  async postRoomShare(u: { id: number; name: string; avatar: string }, room: NonNullable<GlobalMessage['room']>): Promise<void> {
    await this.checkMute(u.id);
    const msg: GlobalMessage = { id: this.nextId++, userId: u.id, name: u.name, avatar: u.avatar, text: '', at: Date.now(), room };
    this.global.push(msg);
    if (this.global.length > GLOBAL_KEEP) this.global.shift();
    this.io.to('global').emit('global:message', msg);
  }

  /** Admins can take a line down from the room. */
  @SubscribeMessage('global:delete')
  globalDelete(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: unknown }) {
    return this.run(s, (u) => {
      if (u.role !== 'admin') throw new ChatError('Bu işlem için yetkin yok.');
      const id = Number(b?.id);
      this.global = this.global.filter((m) => m.id !== id);
      this.io.to('global').emit('global:deleted', { id });
      return {};
    });
  }

  // ------------------------------------------------------------ clan chat

  /** Opens your clan's chat: joins its room and returns the last lines. */
  @SubscribeMessage('clan:join')
  clanJoin(@ConnectedSocket() s: Socket) {
    return this.run(s, async (u) => {
      const m = await this.prisma.clanMember.findUnique({ where: { userId: u.id }, select: { clanId: true } });
      for (const room of s.rooms) if (room.startsWith('clan:')) await s.leave(room);
      if (!m) return { clanId: null, messages: [] };
      await s.join(`clan:${m.clanId}`);
      const rows = await this.prisma.clanMessage.findMany({ where: { clanId: m.clanId }, orderBy: { id: 'desc' }, take: 60 });
      return { clanId: m.clanId, messages: rows.reverse().map(clanLine) };
    });
  }

  @SubscribeMessage('clan:send')
  clanSend(@ConnectedSocket() s: Socket, @MessageBody() b: { text?: unknown }) {
    return this.run(s, async (u) => {
      const m = await this.prisma.clanMember.findUnique({ where: { userId: u.id }, select: { clanId: true } });
      if (!m) throw new ChatError('Bir klanda değilsin.');
      const text = this.prepare(u, b?.text);
      await this.checkMute(u.id);
      const line = await this.clanPost(m.clanId, { userId: u.id, name: u.name, avatar: u.avatar, text, kind: 'chat' });
      return { message: line };
    });
  }

  /** Stores a clan line and sends it to everyone in the clan's chat (old lines are trimmed). */
  async clanPost(clanId: number, l: Omit<ClanLine, 'id' | 'at'>): Promise<ClanLine> {
    const row = await this.prisma.clanMessage.create({ data: { clanId, userId: l.userId, name: l.name.slice(0, 32), avatar: l.avatar.slice(0, 64), text: l.text, kind: l.kind } });
    const line = clanLine(row);
    this.io?.to(`clan:${clanId}`).emit('clan:message', line);
    if (row.id % 20 === 0) {
      const keep = await this.prisma.clanMessage.findMany({ where: { clanId }, orderBy: { id: 'desc' }, skip: CLAN_CHAT_KEEP - 1, take: 1, select: { id: true } });
      if (keep[0]) await this.prisma.clanMessage.deleteMany({ where: { clanId, id: { lt: keep[0].id } } }).catch(() => undefined);
    }
    return line;
  }

  /** A player joined, left or was removed: their tabs leave the old room and reload the clan. */
  clanMoved(userId: number, oldClanId?: number): void {
    if (!this.io) return;
    if (oldClanId) this.io.in(`u:${userId}`).socketsLeave(`clan:${oldClanId}`);
    this.io.to(`u:${userId}`).emit('clan:changed', {});
  }

  /** Something in the clan changed (members, requests, settings): open clan screens refresh. */
  clanNotice(clanId: number, what: 'members' | 'requests'): void {
    this.io?.to(`clan:${clanId}`).emit('clan:update', { what });
  }

  // ------------------------------------------------------------ private messages (friends)

  @SubscribeMessage('dm:history')
  dmHistory(@ConnectedSocket() s: Socket, @MessageBody() b: { friendId?: unknown; before?: unknown }) {
    return this.run(s, async (u) => {
      const friendId = await this.checkFriend(u.id, b?.friendId);
      const before = Number(b?.before) || undefined;
      const rows = await this.prisma.chatMessage.findMany({
        where: {
          deletedAt: null,
          OR: [
            { fromId: u.id, toId: friendId, hiddenFrom: false },
            { fromId: friendId, toId: u.id, hiddenTo: false },
          ],
          ...(before ? { id: { lt: before } } : {}),
        },
        orderBy: { id: 'desc' },
        take: 40,
        select: { id: true, fromId: true, toId: true, text: true, createdAt: true, readAt: true },
      });
      await this.prisma.chatMessage.updateMany({ where: { fromId: friendId, toId: u.id, readAt: null }, data: { readAt: new Date() } });
      return { messages: rows.reverse().map(dmView), more: rows.length === 40 };
    });
  }

  @SubscribeMessage('dm:send')
  dmSend(@ConnectedSocket() s: Socket, @MessageBody() b: { friendId?: unknown; text?: unknown }) {
    return this.run(s, async (u) => {
      const friendId = await this.checkFriend(u.id, b?.friendId);
      const text = this.prepare(u, b?.text);
      const row = await this.prisma.chatMessage.create({
        data: { fromId: u.id, toId: friendId, text },
        select: { id: true, fromId: true, toId: true, text: true, createdAt: true, readAt: true },
      });
      const msg = dmView(row);
      // Both sides (every open tab of each player).
      this.io.to(`u:${friendId}`).to(`u:${u.id}`).emit('dm:message', { ...msg, fromName: u.name, fromAvatar: u.avatar });
      return { message: msg };
    });
  }

  @SubscribeMessage('dm:read')
  dmRead(@ConnectedSocket() s: Socket, @MessageBody() b: { friendId?: unknown }) {
    return this.run(s, async (u) => {
      const friendId = Number(b?.friendId);
      if (!Number.isInteger(friendId)) throw new ChatError('Geçersiz oyuncu.');
      await this.prisma.chatMessage.updateMany({ where: { fromId: friendId, toId: u.id, readAt: null }, data: { readAt: new Date() } });
      return {};
    });
  }

  /**
   * Deletes one of your own messages for both sides. It disappears for both players at once;
   * the row stays (hidden) only as evidence for reports and is purged after 30 days.
   */
  @SubscribeMessage('dm:delete')
  dmDelete(@ConnectedSocket() s: Socket, @MessageBody() b: { id?: unknown }) {
    return this.run(s, async (u) => {
      const id = Number(b?.id);
      const row = Number.isInteger(id) ? await this.prisma.chatMessage.findUnique({ where: { id } }) : null;
      if (!row || row.deletedAt) throw new ChatError('Mesaj bulunamadı.');
      if (row.fromId !== u.id) throw new ChatError('Yalnız kendi mesajını silebilirsin.');
      await this.prisma.chatMessage.update({ where: { id }, data: { deletedAt: new Date() } });
      this.io.to(`u:${row.toId}`).to(`u:${row.fromId}`).emit('dm:deleted', { id, fromId: row.fromId, toId: row.toId });
      void this.purge(row.fromId, row.toId);
      return {};
    });
  }

  /** Clears a conversation on your side only (the friend still sees it). */
  @SubscribeMessage('dm:clear')
  dmClear(@ConnectedSocket() s: Socket, @MessageBody() b: { friendId?: unknown }) {
    return this.run(s, async (u) => {
      const friendId = Number(b?.friendId);
      if (!Number.isInteger(friendId) || friendId === u.id) throw new ChatError('Geçersiz oyuncu.');
      await this.prisma.chatMessage.updateMany({ where: { fromId: u.id, toId: friendId }, data: { hiddenFrom: true } });
      await this.prisma.chatMessage.updateMany({ where: { fromId: friendId, toId: u.id }, data: { hiddenTo: true, readAt: new Date() } });
      // Your other open tabs follow.
      this.io.to(`u:${u.id}`).emit('dm:cleared', { friendId });
      void this.purge(u.id, friendId);
      return {};
    });
  }

  /**
   * Really removes what no player can see any more: messages both sides cleared, and
   * deleted ones after 30 days. Nothing goes while the pair has a report (admins need it).
   */
  private async purge(a: number, b: number): Promise<void> {
    try {
      const reported = await this.prisma.playerReport.count({
        where: { OR: [{ reporterId: a, targetId: b }, { reporterId: b, targetId: a }] },
      });
      if (reported) return;
      const pair = { OR: [{ fromId: a, toId: b }, { fromId: b, toId: a }] };
      const monthAgo = new Date(Date.now() - 30 * 24 * 3600_000);
      await this.prisma.chatMessage.deleteMany({
        where: { AND: [pair, { OR: [{ hiddenFrom: true, hiddenTo: true, deletedAt: null }, { deletedAt: { lt: monthAgo } }] }] },
      });
    } catch {
      /* best effort */
    }
  }

  /** Unread private messages per friend. */
  @SubscribeMessage('dm:unread')
  dmUnread(@ConnectedSocket() s: Socket) {
    return this.run(s, async (u) => {
      const rows = await this.prisma.chatMessage.groupBy({ by: ['fromId'], where: { toId: u.id, readAt: null, deletedAt: null, hiddenTo: false }, _count: { _all: true } });
      return { unread: Object.fromEntries(rows.map((r) => [r.fromId, r._count._all])) };
    });
  }

  // ------------------------------------------------------------ rules

  /** Trim, length, flood control, swear filter. */
  private prepare(u: ChatUser, raw: unknown): string {
    const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
    if (!text) throw new ChatError('Mesaj boş olamaz.');
    if (text.length > MAX_LEN) throw new ChatError(`Mesaj en fazla ${MAX_LEN} karakter olabilir.`);
    const now = Date.now();
    const recent = (this.sends.get(u.id) ?? []).filter((t) => now - t < 30_000);
    if (recent.length && now - recent[recent.length - 1] < 1500) throw new ChatError('Biraz yavaş yaz.');
    if (recent.length >= 10) throw new ChatError('Çok hızlı yazıyorsun, biraz bekle.');
    recent.push(now);
    this.sends.set(u.id, recent);
    if (this.sends.size > 5000) for (const [k, v] of this.sends) if (!v.length || now - v[v.length - 1] > 30_000) this.sends.delete(k);
    return cleanChat(text);
  }

  private async checkMute(userId: number): Promise<void> {
    const now = Date.now();
    let m = this.mutes.get(userId);
    if (!m || now - m.checked > 30_000) {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { chatMutedUntil: true } });
      m = { until: u?.chatMutedUntil?.getTime() ?? 0, checked: now };
      this.mutes.set(userId, m);
    }
    if (m.until > now) {
      const min = Math.ceil((m.until - now) / 60_000);
      throw new ChatError(`Genel sohbette ${min} dakika susturuldun.`);
    }
  }

  /** Admin panel: the next message reads the new mute at once. */
  forgetMute(userId: number): void {
    this.mutes.delete(userId);
  }

  private async checkFriend(me: number, raw: unknown): Promise<number> {
    const friendId = Number(raw);
    if (!Number.isInteger(friendId) || friendId === me) throw new ChatError('Geçersiz oyuncu.');
    const f = await this.prisma.friendship.findFirst({
      where: { status: 'accepted', OR: [{ userId: me, friendId }, { userId: friendId, friendId: me }] },
      select: { id: true },
    });
    if (!f) throw new ChatError('Sadece arkadaşlarına mesaj gönderebilirsin.');
    if (await blockedBetween(this.prisma, me, friendId)) throw new ChatError('Bu oyuncuyla mesajlaşamazsın.');
    return friendId;
  }
}

class ChatError extends Error {}

function clanLine(r: { id: number; userId: number | null; name: string; avatar: string; text: string; kind: string; createdAt: Date }): ClanLine {
  return { id: r.id, userId: r.userId, name: r.name, avatar: r.avatar, text: r.text, kind: r.kind, at: r.createdAt.getTime() };
}

function dmView(r: { id: number; fromId: number; toId: number; text: string; createdAt: Date; readAt: Date | null }) {
  return { id: r.id, fromId: r.fromId, toId: r.toId, text: r.text, at: r.createdAt.getTime(), read: !!r.readAt };
}
