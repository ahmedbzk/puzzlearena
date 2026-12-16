import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { API_URL, GameId, MatchKind, UserProfile, Variant, readToken } from '../api/api.service';
import { translate, translateServer } from '../i18n/i18n.service';

/** Online ways to play (server: src/arena/arena.config.ts). */
export type ArenaKind = Exclude<MatchKind, 'bots'>;
export type QueueKind = 'quick' | 'ranked' | 'duel' | 'royale';
export type SoloKind = 'daily' | 'rush';
export type AttackKind = 'scramble' | 'freeze' | 'fog';
export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'between' | 'ended';

export interface RoomSettings {
  /** What the lobby will play: a private race, or a queue the party enters together. */
  party: 'private' | 'teams' | QueueKind;
  mode: number;
  variant: Variant;
  picture: string;
  sabotage: boolean;
  maxPlayers: number;
  /** Room name the host typed (open rooms list; empty: "<host> odası"). */
  name?: string;
}

export interface RoomParticipant {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  /** A showcase room's host (league account): a bot shown as a player. */
  asPlayer?: boolean;
  /** Difficulty the host picked for a lobby bot (null: the usual mix). */
  botLevel?: 'easy' | 'normal' | 'hard' | 'expert' | null;
  /** Cosmetics (shown when someone watches this board). */
  frame?: string | null;
  table?: string | null;
  isMe: boolean;
  /** Team match: 0 (A) or 1 (B). */
  team?: number | null;
  /** Private room lobby: pressed "Hazır" (bots and the host always are). */
  ready?: boolean;
  progress: number;
  finishedAt: number | null;
  knockedOut: number | null;
  left: boolean;
  away: boolean;
  energy: number | null;
  solved: number | null;
}

export interface RoomView {
  id: string;
  code: string | null;
  kind: ArenaKind;
  game: GameId;
  ranked: boolean;
  phase: RoomPhase;
  hostId: string | null;
  /** Showcase room: when its host starts the match (server clock); null = not counting. */
  autoStartAt?: number | null;
  settings: RoomSettings;
  /** The room has a password (the password itself never reaches clients). */
  locked?: boolean;
  /** >0: the room has its own picture (fetch with room:pictureGet). */
  pictureVer?: number;
  round: number;
  rounds: number;
  participants: RoomParticipant[];
}

export interface RoundInfo {
  round: number;
  seed: number;
  mode: number;
  pieceCount: number;
  picture: string;
  variant: Variant;
  /** Server epoch ms when the round starts (after the countdown). */
  startsAt: number;
  serverNow: number;
  /** Rush: when time runs out. */
  endsAt: number | null;
  /** After the first finisher: when the others' time runs out (server epoch ms). */
  graceEndsAt?: number | null;
  /** Memory: every face, for the 1 s look before the countdown (only on rounds with a countdown). */
  preview?: number[];
  kind: ArenaKind;
  /** jigsaw / sudoku / memory. */
  game?: string;
  rounds: number;
  /** Rush: puzzles solved so far. */
  solved?: number;
  pieces?: number;
}

export interface QueueStatus {
  kind: QueueKind;
  /** Which game's queue (a Hızlı Oyun search can wait in several). */
  game?: string;
  mode?: number;
  waiting: number;
  needed: number;
  maxPlayers: number;
  /** Who is waiting in this queue right now. */
  players?: { name: string; avatar: string; me: boolean }[];
  botsFill: boolean;
  startsInMs: number | null;
}

export interface FinalStanding {
  placement: number;
  id: string;
  userId: number | null;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  asPlayer?: boolean;
  finishedAt: number | null;
  progress: number;
  left: boolean;
  knockedOut: number | null;
  solved: number | null;
  team?: number | null;
}

export interface PlayerOutcome {
  placement: number;
  xpGained: number;
  coinsGained: number;
  ratingChange: number | null;
  ratingAfter: number;
  tierChanged: { from: string; to: string } | null;
  levelUp: number | null;
  personalBest: boolean;
  /** No energy left: counted, but no XP or gold. */
  practice?: boolean;
}

export interface MatchEnd {
  matchId?: number;
  kind?: ArenaKind;
  error?: string;
  standings: FinalStanding[];
  me?: PlayerOutcome | null;
  user?: UserProfile;
  daily?: { day: string; counted: boolean; timeMs: number; bestTimeMs: number; rank: number; total: number };
  rush?: { score: number; pieces: number; personalBest: boolean; previousBest: number | null };
}

export interface AttackEvent {
  from: string;
  to: string;
  kind: AttackKind;
  seed: number;
  pieces: number;
  durationMs: number;
}

export type ArenaEvent =
  | { type: 'queue:update'; data: QueueStatus }
  | { type: 'room:update'; data: RoomView }
  | { type: 'match:round'; data: RoundInfo }
  | { type: 'match:progress'; data: { id: string; progress: number; energy?: number; solved?: number } }
  | { type: 'match:finished'; data: { id: string; finishedAt: number; round: number; endsAt?: number | null } }
  | { type: 'round:end'; data: { round: number; eliminated: string[]; survivors: string[] } }
  | { type: 'match:attack'; data: AttackEvent }
  | { type: 'match:emote'; data: { id: string; emoji: string } }
  | { type: 'match:end'; data: MatchEnd }
  | { type: 'room:kicked'; data: object }
  | { type: 'room:rematch'; data: { code: string; game: string; from: string } }
  | { type: 'room:chat'; data: RoomChatLine }
  | { type: 'room:chatlog'; data: RoomChatLine[] }
  | { type: 'spec:actions'; data: { id: string; items: unknown[] } }
  | { type: 'spec:reset'; data: { id: string; spec: SpecPuzzleView } }
  | { type: 'disconnected'; data: null }
  | { type: 'reconnected'; data: null };

/** The puzzle a watched player is on. */
export interface SpecPuzzleView {
  round: number;
  seed: number;
  mode: number;
  pieceCount: number;
  picture: string;
  variant: Variant;
}

export interface WatchResult {
  id: string;
  spec: SpecPuzzleView;
  items: unknown[];
  isBot: boolean;
}

/** One line of a room's lobby chat. */
export interface RoomChatLine {
  id: number;
  pid: string;
  name: string;
  avatar: string;
  text: string;
  at: number;
  /** Shown as a big sticker instead of text (an emote sent in the room lobby; client-side only). */
  emote?: string;
}

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string; code?: string };

export interface ResumeResult {
  inRoom: boolean;
  queued?: boolean;
  room?: RoomView;
  round?: RoundInfo | null;
  chat?: RoomChatLine[];
  /** Memory: pairs already found on our board, [cardA, cardB, face]. */
  found?: [number, number, number][];
}

const SERVER_URL = API_URL.replace(/\/api$/, '');
const SERVER_EVENTS = [
  'queue:update',
  'room:update',
  'match:round',
  'match:progress',
  'match:finished',
  'round:end',
  'match:attack',
  'match:emote',
  'match:end',
  'spec:actions',
  'spec:reset',
  'room:kicked',
  'room:rematch',
  'room:chat',
  'room:chatlog',
] as const;

/**
 * One socket.io connection to the arena, shared by every screen.
 * Requests answer through acks; everything else arrives on `events`.
 */
@Injectable({ providedIn: 'root' })
export class ArenaClient {
  readonly connected = signal(false);
  /** Fires when the server drops this socket because the account was suspended. */
  readonly banned = new Subject<void>();
  /** Fires when the server drops this socket because the account signed in on another device. */
  readonly replaced = new Subject<void>();
  readonly events = new Subject<ArenaEvent>();
  /** Last measured round trip in ms (null = not measured yet). */
  readonly rtt = signal<number | null>(null);
  private pingTimer?: ReturnType<typeof setInterval>;
  /** server clock − local clock, in ms (refreshed with every round). */
  private clockOffset = 0;
  private socket?: Socket;
  private ready?: Promise<void>;

  /** Server time now, from the local clock. */
  serverNow(): number {
    return Date.now() + this.clockOffset;
  }

  syncClock(serverNow: number): void {
    this.clockOffset = serverNow - Date.now();
  }

  connect(): Promise<void> {
    if (this.socket?.connected && this.ready) return this.ready;
    if (this.ready) return this.ready;
    const socket = io(`${SERVER_URL}/arena`, {
      auth: (cb) => cb({ token: readToken() ?? '' }),
      transports: ['websocket'],
      reconnectionDelay: 800,
    });
    this.socket = socket;
    for (const ev of SERVER_EVENTS) {
      socket.on(ev, (data: unknown) => this.events.next({ type: ev, data } as ArenaEvent));
    }
    let first = true;
    this.ready = new Promise<void>((resolve, reject) => {
      socket.on('arena:ready', () => {
        this.connected.set(true);
        this.startPing();
        if (first) {
          first = false;
          resolve();
        } else {
          this.events.next({ type: 'reconnected', data: null });
        }
      });
      socket.on('arena:error', (e: { message?: string }) => {
        if (e?.message === 'Hesabın askıya alındı.') this.banned.next();
        if (e?.message === 'Hesabına başka bir cihazdan giriş yapıldı.') this.replaced.next();
        if (first) reject(new Error(e?.message ? translateServer(e.message) : translate('arena.err.rejected')));
      });
      socket.on('connect_error', () => {
        if (first) reject(new Error(translate('arena.err.unreachable')));
      });
    }).catch((e) => {
      this.disconnect();
      throw e;
    });
    socket.on('disconnect', () => {
      this.connected.set(false);
      this.rtt.set(null);
      this.events.next({ type: 'disconnected', data: null });
    });
    return this.ready;
  }

  async request<T = object>(event: string, body: object = {}): Promise<Ack<T>> {
    await this.connect();
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: translate('arena.err.timeout') }), 10_000);
      this.socket!.emit(event, body, (ack: Ack<T>) => {
        clearTimeout(timer);
        if (ack && !ack.ok) resolve({ ok: false, error: translateServer(ack.error), ...(ack.code ? { code: ack.code } : {}) });
        else resolve(ack ?? { ok: false, error: translate('arena.err.empty') });
      });
    });
  }

  /** Measures the round trip every few seconds (the connection bars in a match). */
  private startPing(): void {
    if (this.pingTimer) return;
    const once = () => {
      const s = this.socket;
      if (!s?.connected) return;
      const t0 = performance.now();
      s.timeout(5000).emit('ping:rtt', {}, (err: unknown) => this.rtt.set(err ? 5000 : Math.round(performance.now() - t0)));
    };
    once();
    this.pingTimer = setInterval(once, 4000);
  }

  /** Fire-and-forget (moves, stats, emotes). */
  send(event: string, body: object): void {
    this.socket?.emit(event, body);
  }

  disconnect(): void {
    clearInterval(this.pingTimer);
    this.pingTimer = undefined;
    this.rtt.set(null);
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = undefined;
    this.ready = undefined;
    this.connected.set(false);
  }
}
