import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { API_URL, readToken } from '../api/api.service';
import { translate, translateServer } from '../i18n/i18n.service';
import { AuthService, SESSION_REPLACED } from './auth.service';

export type ClanRole = 'leader' | 'officer' | 'member';

export interface ClanSummary {
  id: number;
  name: string;
  tag: string;
  badge: string;
  color: string;
  description: string;
  open: boolean;
  minLevel: number;
  members: number;
  maxMembers: number;
  weekPoints: number;
  rank?: number | null;
  /** Leader's name (clan search list only). */
  leader?: string | null;
}

export interface ClanMemberView {
  id: number;
  username: string;
  avatar: string;
  level: number;
  role: ClanRole;
  weekPoints: number;
  online: boolean;
  joinedAt: number;
}

/** My clan as the server sends it (members is the list here, not a count). */
export interface MyClan extends Omit<ClanSummary, 'members'> {
  members: ClanMemberView[];
  requests: { id: number; username: string; avatar: string; level: number; at: number }[];
  myRole: ClanRole | null;
  chestTiers: { min: number; coins: number }[];
  thisWeekTier: number;
  weekEndsAt: number;
}

export interface ClanChest {
  week: string;
  tier: number;
  coins: number;
  clanPoints?: number;
  myPoints?: number;
  claimable: boolean;
  claimed: boolean;
}

export interface ClanList {
  clans: ClanSummary[];
  myClanId: number | null;
  requested: number[];
  createCost: number;
  badges: string[];
  colors: string[];
}

export interface ClanLine {
  id: number;
  userId: number | null;
  name: string;
  avatar: string;
  text: string;
  kind: string;
  at: number;
}

export interface ClanCreate {
  name: string;
  tag: string;
  badge: string;
  color: string;
  description: string;
  open: boolean;
  minLevel: number;
}

type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const SERVER_URL = API_URL.replace(/\/api$/, '');

/**
 * Clans over REST, plus the clan chat on the "/chat" socket while the clan window is open.
 * `mine()` also feeds the lobby button (badge, pending requests, chest ready).
 */
@Injectable({ providedIn: 'root' })
export class ClanService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private socket?: Socket;

  readonly clan = signal<MyClan | null>(null);
  readonly chest = signal<ClanChest | null>(null);
  readonly loaded = signal(false);
  readonly lines = signal<ClanLine[]>([]);
  readonly chatError = signal<string | null>(null);
  readonly connected = signal(false);
  /** Lobby badge: join requests to answer, or a chest to open. */
  readonly attention = computed(() => (this.clan()?.requests.length ?? 0) + (this.chest()?.claimable ? 1 : 0));

  constructor() {
    effect(
      () => {
        const signedIn = this.auth.loggedIn();
        untracked(() => {
          if (signedIn) this.refresh();
          else {
            this.closeChat();
            this.clan.set(null);
            this.chest.set(null);
            this.loaded.set(false);
          }
        });
      },
      { allowSignalWrites: true },
    );
  }

  refresh(): void {
    this.http.get<{ clan: MyClan | null; chest: ClanChest }>(`${API_URL}/clans/mine`).subscribe({
      next: (r) => this.apply(r),
      error: () => undefined,
    });
  }

  private apply(r: { clan: MyClan | null; chest?: ClanChest }): void {
    this.clan.set(r.clan);
    if (r.chest) this.chest.set(r.chest);
    this.loaded.set(true);
  }

  list(q = ''): Observable<ClanList> {
    return this.http.get<ClanList>(`${API_URL}/clans`, { params: q ? { q } : {} });
  }

  week(): Observable<{ week: string; endsAt: number; clans: ClanSummary[] }> {
    return this.http.get<{ week: string; endsAt: number; clans: ClanSummary[] }>(`${API_URL}/clans/week`);
  }

  async create(body: ClanCreate): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<{ clan: MyClan; chest: ClanChest }>(`${API_URL}/clans`, body)));
    this.auth.refresh();
    this.rejoinChat();
  }

  /** Open clan: you are in. Closed clan: a request is left ({ requested: true }). */
  async join(id: number): Promise<{ requested?: boolean }> {
    const r = await firstValueFrom(this.http.post<{ requested?: boolean; joined?: boolean; clan?: MyClan; chest?: ClanChest }>(`${API_URL}/clans/${id}/join`, {}));
    if (r.joined && r.clan) {
      this.apply({ clan: r.clan, chest: r.chest });
      this.rejoinChat();
    }
    return r;
  }

  cancelRequest(id: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`${API_URL}/clans/${id}/request`));
  }

  async leave(): Promise<void> {
    await firstValueFrom(this.http.post(`${API_URL}/clans/mine/leave`, {}));
    this.clan.set(null);
    this.lines.set([]);
    this.refresh();
  }

  async answer(userId: number, accept: boolean): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<{ clan: MyClan; chest: ClanChest }>(`${API_URL}/clans/mine/requests/${userId}/${accept ? 'accept' : 'reject'}`, {})));
  }

  async kick(userId: number): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<{ clan: MyClan; chest: ClanChest }>(`${API_URL}/clans/mine/members/${userId}/kick`, {})));
  }

  async setRole(userId: number, role: ClanRole): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<{ clan: MyClan; chest: ClanChest }>(`${API_URL}/clans/mine/members/${userId}/role/${role}`, {})));
  }

  async saveSettings(body: Partial<ClanCreate>): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<{ clan: MyClan; chest: ClanChest }>(`${API_URL}/clans/mine/settings`, body)));
  }

  async claimChest(): Promise<{ coins: number; tier: number; balance: number }> {
    const r = await firstValueFrom(this.http.post<{ coins: number; tier: number; balance: number }>(`${API_URL}/clans/chest/claim`, {}));
    this.chest.update((c) => (c ? { ...c, claimable: false, claimed: true } : c));
    return r;
  }

  // ------------------------------------------------------------ clan chat

  openChat(): void {
    if (this.socket) return;
    const socket = io(`${SERVER_URL}/chat`, { auth: (cb) => cb({ token: readToken() ?? '' }), transports: ['websocket'], reconnectionDelay: 1000 });
    this.socket = socket;
    socket.on('chat:ready', () => {
      this.connected.set(true);
      this.rejoinChat();
    });
    socket.on('disconnect', () => this.connected.set(false));
    socket.on('chat:error', (e: { message?: string }) => {
      if (e?.message === SESSION_REPLACED) this.auth.kickReplaced();
      this.chatError.set(e?.message ? translateServer(e.message) : translate('chat.offline'));
    });
    socket.on('clan:message', (l: ClanLine) => {
      this.lines.update((all) => [...all.slice(-99), l]);
      // Someone joined / left / changed role: the member list follows.
      if (l.kind !== 'chat') this.refresh();
    });
    socket.on('clan:changed', () => {
      this.refresh();
      this.rejoinChat();
    });
    socket.on('clan:update', () => this.refresh());
  }

  closeChat(): void {
    this.socket?.disconnect();
    this.socket = undefined;
    this.connected.set(false);
  }

  private rejoinChat(): void {
    this.socket?.emit('clan:join', {}, (r: Ack<{ clanId: number | null; messages: ClanLine[] }>) => {
      if (r.ok) this.lines.set(r.messages);
    });
  }

  send(text: string): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        this.chatError.set(translate('chat.offline'));
        return resolve(false);
      }
      this.socket.emit('clan:send', { text }, (r: Ack) => {
        this.chatError.set(r.ok ? null : translateServer(r.error));
        resolve(r.ok);
      });
    });
  }
}
