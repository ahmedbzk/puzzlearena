import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { io, Socket } from 'socket.io-client';
import { API_URL, readToken } from '../api/api.service';
import { translate, translateServer } from '../i18n/i18n.service';
import { AuthService, SESSION_REPLACED } from '../services/auth.service';
import { CommunityService } from '../services/community.service';

export interface GlobalLine {
  id: number;
  userId: number;
  name: string;
  avatar: string;
  text: string;
  at: number;
  /** A private room shared from its lobby: shown as a card with a join button. */
  room?: { code: string; game: string; party: string; locked: boolean; players: number; maxPlayers: number };
}

export interface DmLine {
  id: number;
  fromId: number;
  toId: number;
  text: string;
  at: number;
  read: boolean;
}

type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const SERVER_URL = API_URL.replace(/\/api$/, '');

/**
 * Lobby chat: global room + private messages with friends, on the "/chat" socket.
 * The socket is open only while the chat panel is (no cost for players who never chat);
 * unread private messages come with the friends heartbeat the rest of the time.
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private auth = inject(AuthService);
  private community = inject(CommunityService);
  private socket?: Socket;

  readonly open = signal(false);
  /** 'global', 'friends' (the list) or a friend's user id. */
  readonly channel = signal<'global' | 'friends' | number>('global');
  readonly connected = signal(false);
  readonly global = signal<GlobalLine[]>([]);
  readonly dms = signal<Record<number, DmLine[]>>({});
  readonly unread = signal<Record<number, number>>({});
  readonly error = signal<string | null>(null);
  /** A private chat shown inside another screen (the room lobby): its messages count as read. */
  readonly inlineDm = signal<number | null>(null);
  /** Unread private messages (badge on the chat button). */
  readonly unreadTotal = computed(() => Object.values(this.unread()).reduce((s, n) => s + n, 0));
  /** Count from the heartbeat while the socket is closed. */
  readonly pingUnread = signal(0);
  readonly badge = computed(() => (this.connected() ? this.unreadTotal() : this.pingUnread()));

  constructor() {
    effect(
      () => {
        const signedIn = this.auth.loggedIn();
        untracked(() => {
          if (!signedIn) this.reset();
        });
      },
      { allowSignalWrites: true },
    );
  }

  toggle(channel?: 'global' | 'friends' | number): void {
    if (channel !== undefined) this.select(channel);
    const next = channel !== undefined ? true : !this.open();
    this.open.set(next);
    if (next) this.connect();
    else if (!this.holders) this.disconnect();
  }

  select(channel: 'global' | 'friends' | number): void {
    this.channel.set(channel);
    this.error.set(null);
    if (typeof channel === 'number' && this.socket?.connected) this.loadDm(channel);
  }

  /** Screens that show the global chat inline (the room lobby) keep the socket while shown. */
  private holders = 0;
  hold(): void {
    this.holders++;
    this.connect();
  }
  release(): void {
    this.holders = Math.max(0, this.holders - 1);
    if (!this.holders && !this.open()) this.disconnect();
  }

  /** Writes to the global room whatever channel the panel is on. */
  sendGlobal(text: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        this.error.set(translate('chat.offline'));
        return resolve(false);
      }
      this.socket.emit('global:send', { text }, (r: Ack) => {
        this.error.set(r.ok ? null : translateServer(r.error));
        resolve(r.ok);
      });
    });
  }

  private connect(): void {
    if (this.socket) return;
    const socket = io(`${SERVER_URL}/chat`, { auth: (cb) => cb({ token: readToken() ?? '' }), transports: ['websocket'], reconnectionDelay: 1000 });
    this.socket = socket;
    socket.on('chat:ready', () => {
      this.connected.set(true);
      socket.emit('global:join', {}, (r: Ack<{ messages: GlobalLine[] }>) => r.ok && this.global.set(r.messages));
      socket.emit('dm:unread', {}, (r: Ack<{ unread: Record<number, number> }>) => r.ok && this.unread.set(r.unread));
      const ch = this.channel();
      if (typeof ch === 'number') this.loadDm(ch);
      const inl = this.inlineDm();
      if (inl !== null && inl !== ch) this.loadDm(inl);
    });
    socket.on('chat:error', (e: { message?: string }) => {
      if (e?.message === 'Hesabın askıya alındı.') this.auth.kickBanned();
      if (e?.message === SESSION_REPLACED) this.auth.kickReplaced();
      this.error.set(e?.message ? translateServer(e.message) : translate('chat.offline'));
    });
    socket.on('disconnect', () => this.connected.set(false));
    socket.on('global:message', (m: GlobalLine) => this.global.update((l) => [...l.slice(-59), m]));
    socket.on('global:deleted', (d: { id: number }) => this.global.update((l) => l.filter((m) => m.id !== d.id)));
    socket.on('dm:deleted', (d: { id: number; fromId: number; toId: number }) => {
      const me = this.auth.user()?.id;
      const friend = d.fromId === me ? d.toId : d.fromId;
      this.dms.update((all) => (all[friend] ? { ...all, [friend]: all[friend].filter((m) => m.id !== d.id) } : all));
    });
    socket.on('dm:cleared', (d: { friendId: number }) => {
      this.dms.update((all) => ({ ...all, [d.friendId]: [] }));
      this.unread.update((u) => ({ ...u, [d.friendId]: 0 }));
    });
    socket.on('dm:message', (m: DmLine) => {
      const me = this.auth.user()?.id;
      const friend = m.fromId === me ? m.toId : m.fromId;
      this.dms.update((d) => (d[friend] ? { ...d, [friend]: [...d[friend], m] } : d));
      if (m.fromId !== me) {
        if ((this.open() && this.channel() === friend) || this.inlineDm() === friend) socket.emit('dm:read', { friendId: friend });
        else this.unread.update((u) => ({ ...u, [friend]: (u[friend] ?? 0) + 1 }));
      }
    });
  }

  /** Deletes one of your own private messages for both sides. */
  deleteDm(id: number): void {
    this.socket?.emit('dm:delete', { id }, (r: Ack) => this.error.set(r.ok ? null : translateServer(r.error)));
  }

  /** Clears a conversation on your side only. */
  clearDm(friendId: number): void {
    this.socket?.emit('dm:clear', { friendId }, (r: Ack) => {
      if (!r.ok) this.error.set(translateServer(r.error));
    });
  }

  private disconnect(): void {
    this.socket?.disconnect();
    this.socket = undefined;
    this.connected.set(false);
    // the heartbeat count takes over while closed
    this.pingUnread.set(this.unreadTotal());
  }

  private reset(): void {
    this.disconnect();
    this.open.set(false);
    this.global.set([]);
    this.dms.set({});
    this.unread.set({});
    this.pingUnread.set(0);
  }

  private loadDm(friendId: number): void {
    this.socket?.emit('dm:history', { friendId }, (r: Ack<{ messages: DmLine[] }>) => {
      if (!r.ok) {
        this.error.set(translateServer(r.error));
        return;
      }
      this.dms.update((d) => ({ ...d, [friendId]: r.messages }));
      this.unread.update((u) => ({ ...u, [friendId]: 0 }));
    });
  }

  send(text: string): Promise<boolean> {
    const ch = this.channel();
    const body = typeof ch === 'number' ? { friendId: ch, text } : { text };
    if (ch === 'friends') return Promise.resolve(false);
    const event = typeof ch === 'number' ? 'dm:send' : 'global:send';
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        this.error.set(translate('chat.offline'));
        return resolve(false);
      }
      this.socket.emit(event, body, (r: Ack) => {
        this.error.set(r.ok ? null : translateServer(r.error));
        resolve(r.ok);
      });
    });
  }

  /** Opens a private chat inside another screen (history loads, unread clears). */
  openDm(friendId: number | null): void {
    this.inlineDm.set(friendId);
    if (friendId !== null && this.socket?.connected) this.loadDm(friendId);
  }

  /** Sends a private message whatever the chat panel shows. */
  sendDm(friendId: number, text: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        this.error.set(translate('chat.offline'));
        return resolve(false);
      }
      this.socket.emit('dm:send', { friendId, text }, (r: Ack) => {
        this.error.set(r.ok ? null : translateServer(r.error));
        resolve(r.ok);
      });
    });
  }

  /** Admins: take a line down from the global room. */
  remove(id: number): void {
    this.socket?.emit('global:delete', { id }, () => undefined);
  }

  /** Lines from blocked players are hidden. */
  visibleGlobal = computed(() => this.global().filter((m) => !this.community.isBlocked(m.userId)));
}
