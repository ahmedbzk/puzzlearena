import { BANNED, LIVE, closedReason } from '../live/live-config';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { takeEnergy } from '../users/energy-store';
import { randomBytes } from 'crypto';
import type { Namespace } from 'socket.io';
import { localDate, localDayKey, toInstant } from '../common/time';
import { MatchRecorder, PlayerOutcome, RecordPlayer } from '../matches/match-recorder.service';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { flagCheat } from '../common/cheat-flag';
import { formGroups } from './matchmaking';
import { START_RATING, UNRANKED_REQUIRED, gameById } from '../users/progression';
import {
  AttackKind,
  DAILY_SIZES,
  GAME_ARENA,
  PICTURES,
  DAILY_PICTURES,
  PRIVATE_MAX_PLAYERS,
  QUEUES,
  QUEUE_KINDS,
  QueueKind,
  RUSH_DURATION_MS,
  SoloKind,
  Variant,
  PARTY_KINDS,
  ROOM_NAME_MAX,
  TEAM_SIZE,
  MAX_SEARCHES,
  SHOWCASE_ROOMS,
  PartyKind,
  BOT_LEVELS,
  BotLevel,
} from './arena.config';
import { rulesOf, royaleQueueFinal } from './games';
import { CHAT_MAX, Participant, PlayStats, Room, RoomHost, RoomSettings, progressOf } from './room';
import { cleanChat } from '../chat/profanity';
import { BOT_PROFILES, BotProfile, ONLINE_ASPECT, PLAYER_COLORS, chooseGrid, subSeed } from './shared';

/** Bots never all pop in at once: in the search they join one by one, about every 3 s. */
const BOT_JOIN_EVERY_MS = 3000;

export interface ArenaUser {
  id: number;
  name: string;
  avatar: string;
}

interface Waiting {
  user: ArenaUser;
  socketId: string;
  joinedAt: number;
  /** Ranked queues: the player's league rating in this game (matched against similar ones). */
  rating?: number;
  /** Bots that may join this player's search, in the order they would appear (shuffled once). */
  bots: BotProfile[];
}


/** Thrown to the gateway as a readable message. */
export class ArenaError extends Error {
  constructor(
    message: string,
    /** Machine-readable reason for the client (e.g. 'password'). */
    readonly code?: string,
  ) {
    super(message);
  }
}

/** A private room shared to the global chat. */
export interface RoomShare {
  code: string;
  game: string;
  party: string;
  locked: boolean;
  players: number;
  maxPlayers: number;
}

/** Data URL of a room picture (~350 KB of image). */
const PICTURE_MAX_CHARS = 480_000;
const ROOM_PASSWORD_MAX = 20;
const SHARE_EVERY_MS = 60_000;
const RANKED_NO_ROOM = 'Dereceli maçlar odayla oynanmaz; tek başına eşleşmeye gir.';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RANKED_SOLO = 'Dereceli tek başına oynanır; partiyle oynanamaz.';
const VARIANTS: Variant[] = ['classic', 'rotate'];

/**
 * Online play: matchmaking queues, private rooms, solo daily/rush sessions.
 * Rooms run the match (see room.ts); this service persists results and talks to sockets.
 */
@Injectable()
export class ArenaService implements RoomHost, OnModuleDestroy {
  private log = new Logger('Arena');
  private io?: Namespace;
  private rooms = new Map<string, Room>();
  private byCode = new Map<string, Room>();
  private userRoom = new Map<number, Room>();
  /** Finished matches that may be replayed with the same people (room id → who and how). */
  private rematches = new Map<string, Rematch>();
  /** Player → their last finished match (for "Rövanş"). */
  private lastMatch = new Map<number, string>();
  private queues = new Map<string, Waiting[]>();
  /** Player → the queues they wait in (Hızlı Oyun may search several games at once). */
  private userQueue = new Map<number, string[]>();
  /** Started rooms whose energy was spent but not yet settled (match recorded, or refunded). */
  private owed = new Set<Room>();
  /** "userId|game|day": a paid daily attempt was started today (the first one is the one that counts). */
  private dailyStarted = new Set<string>();
  private matchmaker = setInterval(() => {
    this.kickBanned();
    this.matchmake();
  }, 1000);

  constructor(
    private prisma: PrismaService,
    private recorder: MatchRecorder,
  ) {}

  attach(io: Namespace): void {
    this.io = io;
    void this.keepShowcase();
  }

  // ------------------------------------------------------------ showcase rooms

  /** Slot → its showcase room (rebuilt when a player takes it over or it closes). */
  private showcase = new Map<number, Room>();
  private showcaseTimer = setInterval(() => void this.keepShowcase(), 10_000);
  private showcaseBusy = false;

  /**
   * Keeps SHOWCASE_ROOMS open on the room list, each hosted by a league account. A player who
   * joins becomes the host (a normal friendly room: no energy, no rewards) and a new showcase
   * room takes the slot. SHOWCASE_ROOMS=0 in the environment turns them off.
   */
  private async keepShowcase(): Promise<void> {
    if (process.env.SHOWCASE_ROOMS === '0' || this.showcaseBusy || !this.io) return;
    this.showcaseBusy = true;
    try {
      const missing = SHOWCASE_ROOMS.map((_, i) => i).filter((i) => {
        const room = this.showcase.get(i);
        return !room || !room.showcase || room.phase !== 'lobby' || !this.rooms.has(room.id);
      });
      if (!missing.length) return;
      const busy = new Set([...this.showcase.values()].filter((r) => r.showcase).flatMap((r) => r.participants.map((p) => p.name)));
      const hosts = (await this.prisma.user.findMany({ where: { role: 'bot' }, select: { username: true, avatar: true }, take: 300 })).filter((h) => !busy.has(h.username));
      if (!hosts.length) return;
      for (const i of missing) {
        const def = SHOWCASE_ROOMS[i];
        if (closedReason(def.game, def.party)) continue;
        const host = hosts.splice(Math.floor(Math.random() * hosts.length), 1)[0];
        if (!host) break;
        const settings = this.cleanSettings({ party: def.party, mode: def.mode, maxPlayers: def.maxPlayers, name: def.name }, { party: 'private', mode: rulesOf(def.game).defaultMode, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 }, def.game);
        let code = '';
        do code = Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
        while (this.byCode.has(code));
        const room = this.newRoom('private', def.game, settings, false, code);
        room.addHostBot(host.username, host.avatar, null);
        this.showcase.set(i, room);
      }
    } catch (e) {
      this.log.warn(`Vitrin odaları kurulamadı: ${e instanceof Error ? e.message : e}`);
    } finally {
      this.showcaseBusy = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.matchmaker);
    clearInterval(this.showcaseTimer);
    this.rooms.forEach((r) => r.dispose());
    // Matches cut short by the shutdown never pay out: give their energy back.
    await Promise.all([...this.owed].map((r) => this.refundRoom(r)));
  }

  // ------------------------------------------------------------ bans

  /** Banned while connected: out of every queue/room and off the socket. */
  kickBanned(): void {
    if (!BANNED.size || !this.io) return;
    for (const socket of this.io.sockets.values()) {
      const user = socket.data?.user as ArenaUser | undefined;
      if (user && BANNED.has(user.id)) this.dropBanned(socket, user.id);
    }
  }

  dropBanned(socket: { emit(ev: string, data: unknown): unknown; disconnect(close?: boolean): unknown }, userId: number): void {
    this.leave(userId);
    socket.emit('arena:error', { message: 'Hesabın askıya alındı.' });
    socket.disconnect(true);
  }

  // ------------------------------------------------------------ status

  status() {
    let waiting = 0;
    this.queues.forEach((q) => (waiting += q.length));
    let playing = 0;
    this.rooms.forEach((r) => (playing += r.activeHumans.length));
    return { waiting, playing, online: this.io?.sockets.size ?? 0 };
  }

  /** Today's daily puzzle for a game: same for everyone. */
  daily(game: string, now = new Date()) {
    const day = localDayKey(now);
    let h = 2166136261;
    for (const ch of `${game}:${day}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const seed = subSeed(h >>> 0, 11) % 2 ** 31;
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    const mode = DAILY_SIZES[weekday];
    return { day, game, seed, mode, picture: DAILY_PICTURES[(h >>> 0) % DAILY_PICTURES.length], pieceCount: gridCount(mode) };
  }

  // ------------------------------------------------------------ queues

  async joinQueue(user: ArenaUser, socketId: string, game: string, kind: QueueKind, mode: number | null, variant: Variant, rawPlayers?: number) {
    const r = await this.joinQueues(user, socketId, [{ game, kind, mode, variant, players: rawPlayers }]);
    return { key: r.keys[0] };
  }

  /**
   * Waits in several queues at once (Hızlı Oyun with more than one game): the first one that
   * forms a match wins and the player leaves the others. Every entry is checked first; one bad
   * entry (e.g. ranked still locked) refuses the whole search.
   */
  async joinQueues(user: ArenaUser, socketId: string, raw: unknown) {
    if (!Array.isArray(raw) || !raw.length || raw.length > MAX_SEARCHES) throw new ArenaError('Geçersiz arama.');
    const entries: { key: string; rating?: number }[] = [];
    for (const e of raw as { game?: unknown; kind?: unknown; mode?: unknown; variant?: unknown; players?: unknown }[]) {
      const players = e?.players === undefined || e?.players === null ? undefined : Number(e.players);
      entries.push(await this.queueEntry(user, String(e?.game ?? ''), e?.kind as QueueKind, e?.mode === undefined ? null : Number(e.mode), (e?.variant as Variant) ?? 'classic', players));
    }
    this.leave(user.id);
    const keys: string[] = [];
    const bots = [...BOT_PROFILES].sort(() => Math.random() - 0.5).slice(0, 8);
    for (const { key, rating } of entries) {
      if (keys.includes(key)) continue;
      keys.push(key);
      const list = this.queues.get(key) ?? [];
      list.push({ user, socketId, joinedAt: Date.now(), rating, bots });
      this.queues.set(key, list);
    }
    this.userQueue.set(user.id, keys);
    keys.forEach((k) => this.queueUpdate(k));
    return { keys };
  }

  /** Checks one queue entry and gives its key (and the ranked rating). */
  private async queueEntry(user: ArenaUser, game: string, kind: QueueKind, mode: number | null, variant: Variant, rawPlayers?: number): Promise<{ key: string; rating?: number }> {
    this.checkGame(game);
    if (!QUEUE_KINDS.includes(kind)) throw new ArenaError('Bilinmeyen mod.');
    this.checkOpen(game, kind);
    if (!VARIANTS.includes(variant)) throw new ArenaError('Bilinmeyen kural.');
    const rules = QUEUES[kind];
    const gameModes = rulesOf(game).queueModes(kind);
    const size = gameModes ? Number(mode) : royaleQueueFinal(game);
    if (gameModes && !gameModes.includes(size)) throw new ArenaError('Bu modda bu parça sayısı yok.');
    // Rotating pieces exist only in jigsaw.
    if (!rulesOf(game).rotate) variant = 'classic';
    // Match size picked in the lobby; players only meet others who picked the same size.
    const players = rules.players && rawPlayers !== undefined ? Number(rawPlayers) : rules.maxPlayers;
    if (rules.players ? !rules.players.includes(players) : players !== rules.maxPlayers) throw new ArenaError('Bu oyuncu sayısı seçilemez.');
    if (rules.ranked) {
      const unranked = await this.prisma.matchPlayer.count({ where: { userId: user.id, match: { ranked: false, gameType: game } } });
      if (unranked < UNRANKED_REQUIRED) throw new ArenaError(`Dereceli için önce ${UNRANKED_REQUIRED} derecesiz maç oynamalısın.`);
      // Ranked is classic only, so every ladder point means the same thing.
      variant = 'classic';
    }
    const key = `${kind}|${game}|${size}|${variant}|${players}`;
    let rating: number | undefined;
    if (rules.ranked) {
      const row = await this.prisma.userRating.findUnique({ where: { userId_gameType: { userId: user.id, gameType: game } }, select: { rating: true } });
      rating = row?.rating ?? START_RATING;
    }
    return { key, rating };
  }

  /** Out of every queue the player waits in. */
  private leaveQueue(userId: number): void {
    const keys = this.userQueue.get(userId);
    if (!keys) return;
    this.userQueue.delete(userId);
    for (const key of keys) {
      const list = (this.queues.get(key) ?? []).filter((w) => w.user.id !== userId);
      if (list.length) this.queues.set(key, list);
      else this.queues.delete(key);
      this.queueUpdate(key);
    }
  }

  private matchmake(): void {
    const now = Date.now();
    // Keys are read one by one: a match formed in one queue takes its players out of the others.
    for (const key of [...this.queues.keys()]) {
      const list = this.queues.get(key);
      if (!list) continue;
      const [kind, game, size, variant, playersRaw] = key.split('|') as [QueueKind, string, string, Variant, string];
      const rules = QUEUES[kind];
      const players = Number(playersRaw) || rules.maxPlayers;
      // Drop waiters whose socket is gone.
      const alive = list.filter((w) => this.io?.sockets.has(w.socketId));
      if (alive.length !== list.length) {
        list.filter((w) => !alive.includes(w)).forEach((w) => this.dropKey(w.user.id, key));
        if (alive.length) this.queues.set(key, alive);
        else this.queues.delete(key);
      }
      if (!alive.length) continue;
      const groups = formGroups(alive, now, players, rules.minHumans, rules.waitMs);
      if (!groups.length) {
        this.queueUpdate(key);
        continue;
      }
      const taken = new Set(groups.flat());
      const rest = alive.filter((w) => !taken.has(w));
      if (rest.length) this.queues.set(key, rest);
      else this.queues.delete(key);
      if (rest.length) this.queueUpdate(key);
      for (const group of groups) {
        // Matched here: out of the other games' queues too.
        group.forEach((w) => this.leaveQueue(w.user.id));
        this.startQueuedMatch(kind, game, Number(size), variant, group, players).catch((e) => this.log.error(`Maç başlatılamadı: ${e instanceof Error ? e.stack : e}`));
      }
    }
  }

  /** One queue fewer for this player (their socket in it is gone). */
  private dropKey(userId: number, key: string): void {
    const keys = (this.userQueue.get(userId) ?? []).filter((k) => k !== key);
    if (keys.length) this.userQueue.set(userId, keys);
    else this.userQueue.delete(userId);
  }

  private async startQueuedMatch(kind: QueueKind, game: string, size: number, variant: Variant, group: Waiting[], players: number) {
    const rules = QUEUES[kind];
    const room = this.newRoom(kind, game, { party: kind, mode: size, variant, picture: 'random', sabotage: rules.sabotage && rulesOf(game).sabotage, maxPlayers: players }, rules.ranked);
    try {
      for (const w of group) await this.addToRoom(room, w.user, w.socketId);
      // The bots the search screen showed are the ones that play.
      const lead = group.reduce((a, b) => (b.joinedAt < a.joinedAt ? b : a));
      const bots = ArenaService.botPlan(kind, players, group.length, lead).map((b) => b.name);
      if (bots.length) room.addBots(group.length + bots.length, bots);
    } catch (e) {
      // Not everyone made it into the room: tell whoever did (and the rest of the group).
      this.log.error(`Maç kurulamadı (${kind}): ${e instanceof Error ? e.stack : e}`);
      for (const w of group) this.toSocket(w.socketId, 'match:end', { error: 'Beklenmeyen bir hata oluştu.', standings: [] });
      await this.abort(room, false);
      return;
    }
    await this.begin(room);
  }

  /**
   * The bots a search will be filled with: in every bot-filled queue (Hızlı Oyun included) bots
   * take every seat the real players leave free, so a 4-player search always plays with 4.
   */
  private static botPlan(kind: QueueKind, players: number, humans: number, lead: Waiting): BotProfile[] {
    const rules = QUEUES[kind];
    const count = rules.fillBots ? Math.min(players, rules.fillTo) - humans : 0;
    return lead.bots.slice(0, Math.max(0, count));
  }

  private queueUpdate(key: string): void {
    const list = this.queues.get(key) ?? [];
    const [kind, game, sizeRaw, , playersRaw] = key.split('|') as [QueueKind, string, string, string, string];
    const rules = QUEUES[kind];
    const oldest = list.length ? Math.min(...list.map((w) => w.joinedAt)) : Date.now();
    const startsInMs = list.length >= rules.minHumans ? Math.max(0, rules.waitMs - (Date.now() - oldest)) : null;
    // Bots drop into the search one by one (every ~3 s, faster when many seats are free) so the
    // player sees them arrive; the last one is in before the match starts.
    let shownBots: BotProfile[] = [];
    if (list.length) {
      const lead = list.reduce((a, b) => (b.joinedAt < a.joinedAt ? b : a));
      const plan = ArenaService.botPlan(kind, Number(playersRaw) || rules.maxPlayers, list.length, lead);
      const every = plan.length ? Math.min(BOT_JOIN_EVERY_MS, (rules.waitMs - 1000) / plan.length) : 0;
      shownBots = plan.slice(0, every ? Math.floor((Date.now() - oldest) / every) : 0);
    }
    for (const w of list) {
      this.io?.to(w.socketId).emit('queue:update', {
        kind,
        game,
        mode: Number(sizeRaw),
        waiting: list.length,
        needed: rules.minHumans,
        maxPlayers: Number(playersRaw) || rules.maxPlayers,
        players: [
          ...list.map((x) => ({ name: x.user.name, avatar: x.user.avatar, me: x.user.id === w.user.id })),
          ...shownBots.map((b) => ({ name: b.name, avatar: b.avatar, me: false })),
        ],
        botsFill: rules.fillBots,
        startsInMs,
      });
    }
  }

  // ------------------------------------------------------------ private rooms

  private static cleanPassword(raw: unknown): string | null {
    const p = String(raw ?? '').trim();
    if (!p) return null;
    if (p.length > ROOM_PASSWORD_MAX) throw new ArenaError(`Şifre en fazla ${ROOM_PASSWORD_MAX} karakter olabilir.`);
    return p;
  }

  async createRoom(user: ArenaUser, socketId: string, game: string, raw: Partial<RoomSettings>, rawPassword?: unknown) {
    const password = ArenaService.cleanPassword(rawPassword);
    this.checkGame(game);
    this.checkOpen(game, 'private');
    const settings = this.cleanSettings(raw, { party: 'private', mode: rulesOf(game).defaultMode, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 }, game);
    this.leave(user.id);
    let code = '';
    do code = Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    while (this.byCode.has(code));
    const room = this.newRoom('private', game, settings, false, code);
    room.password = password;
    await this.addToRoom(room, user, socketId);
    return { code };
  }

  /** Host: set or clear the room password. */
  setPassword(userId: number, raw: unknown) {
    const room = this.hostRoom(userId);
    room.password = ArenaService.cleanPassword(raw);
    room.emitRoom();
  }

  /** A friend invited by someone in the room gets in without the password. */
  allowInvite(code: string, fromUserId: number, friendId: number): void {
    const room = this.byCode.get(String(code ?? '').trim().toUpperCase());
    if (room && room.find(fromUserId)) room.allowed.add(friendId);
  }

  /** What the global chat shows for a shared room (the caller must be in it, lobby only). */
  shareInfo(userId: number): RoomShare {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby' || !room.code) throw new ArenaError('Bu oda paylaşılamaz.');
    if (room.participants.length >= room.settings.maxPlayers) throw new ArenaError('Oda dolu.');
    const now = Date.now();
    if (now - room.sharedAt < SHARE_EVERY_MS) throw new ArenaError(`Bu oda az önce paylaşıldı; ${Math.ceil((SHARE_EVERY_MS - (now - room.sharedAt)) / 1000)} sn sonra tekrar dene.`);
    room.sharedAt = now;
    return { code: room.code, game: room.game, party: room.settings.party, locked: !!room.password, players: room.participants.length, maxPlayers: room.settings.maxPlayers };
  }

  async joinRoom(user: ArenaUser, socketId: string, rawCode: string, rawPassword?: unknown) {
    const code = String(rawCode ?? '').trim().toUpperCase();
    const room = this.byCode.get(code);
    if (!room) throw new ArenaError('Bu kodla bir oda yok.');
    if (room.phase !== 'lobby' && !room.find(user.id)) throw new ArenaError('Bu odada maç başladı.');
    if (room.phase === 'lobby') this.checkOpen(room.game, 'private');
    if (!room.find(user.id) && room.participants.length >= room.settings.maxPlayers) throw new ArenaError('Oda dolu.');
    if (room.password && !room.find(user.id) && !room.allowed.has(user.id)) {
      const given = String(rawPassword ?? '').trim();
      if (!given) throw new ArenaError('Bu oda şifreli.', 'password');
      if (given !== room.password) throw new ArenaError('Şifre yanlış.', 'password');
    }
    const fresh = !room.find(user.id);
    if (this.userRoom.get(user.id) !== room) this.leave(user.id);
    await this.addToRoom(room, user, socketId);
    // Joining is saying you want to play: a new guest starts ready (they can take it back).
    if (fresh && room.phase === 'lobby' && room.hostId !== room.find(user.id)?.id) room.setReady(user.id, true);
    return { code };
  }

  /** A showcase room's host (a league account) starts the match: its guests are all ready. */
  showcaseStart(room: Room): void {
    if (room.kind !== 'private' || room.phase !== 'lobby' || !room.humans.length || !room.allReady) return;
    const party = room.settings.party;
    try {
      this.checkOpen(room.game, 'private');
      if (party !== 'private') this.checkOpen(room.game, party);
    } catch {
      return;
    }
    room.showcase = false;
    if (party === 'teams') {
      room.addBots(TEAM_SIZE * 2);
      room.assignTeams();
      if (!room.teamsReady) return;
      room.kind = 'teams';
    }
    void this.begin(room);
    // Its slot on the room list gets a fresh showcase room.
    void this.keepShowcase();
  }

  updateRoom(userId: number, raw: Partial<RoomSettings>) {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby') throw new ArenaError('Ayarlar şu an değiştirilemez.');
    if (room.hostId !== room.find(userId)?.id) throw new ArenaError('Ayarları sadece oda sahibi değiştirebilir.');
    const settings = this.cleanSettings(raw, room.settings, room.game, !!room.customPicture);
    if (settings.party !== room.settings.party) this.checkOpen(room.game, settings.party);
    // Leaving the private party (or picking a stock picture) drops the uploaded one.
    if (settings.picture !== 'custom') room.customPicture = null;
    if (settings.maxPlayers < room.participants.length) throw new ArenaError('Odada bundan fazla oyuncu var; önce birini çıkar.');
    room.settings = settings;
    room.assignTeams();
    room.emitRoom();
  }

  /**
   * The host's own picture for a private puzzle room: a small JPEG/WebP (the client
   * scales it down). Kept only in memory and only for this room.
   */
  setPicture(userId: number, raw: unknown) {
    const room = this.hostRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby' || room.settings.party !== 'private') throw new ArenaError('Resim yalnız özel odada değiştirilebilir.');
    if (!rulesOf(room.game).rotate) throw new ArenaError('Bu oyunda resim yok.');
    const data = typeof raw === 'string' ? raw : '';
    const head = /^data:image\/(jpeg|webp);base64,/.exec(data);
    if (!head || data.length > PICTURE_MAX_CHARS) throw new ArenaError('Resim çok büyük ya da geçersiz.');
    const bytes = Buffer.from(data.slice(head[0].length, head[0].length + 24), 'base64');
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    const webp = bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP';
    if (!jpeg && !webp) throw new ArenaError('Resim çok büyük ya da geçersiz.');
    room.customPicture = data;
    room.pictureVer++;
    room.settings = { ...room.settings, picture: 'custom' };
    room.emitRoom();
  }

  /** The room's own picture, for its players. */
  getPicture(userId: number) {
    const room = this.ownRoom(userId);
    return { data: room.customPicture, ver: room.pictureVer };
  }

  setReady(userId: number, ready: boolean) {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby') throw new ArenaError('Şu an hazır olunamaz.');
    room.setReady(userId, ready);
  }

  addBot(userId: number, rawLevel?: string) {
    const room = this.hostRoom(userId);
    if (room.settings.party === 'ranked') throw new ArenaError('Dereceli maçlara bot eklenemez.');
    const level = (rawLevel && rawLevel in BOT_LEVELS ? rawLevel : 'normal') as BotLevel;
    if (!room.addOneBot(level)) throw new ArenaError('Odada boş yer yok.');
  }

  setBotLevel(userId: number, id: string, rawLevel: string) {
    const room = this.hostRoom(userId);
    if (!(rawLevel in BOT_LEVELS)) throw new ArenaError('Bilinmeyen zorluk.');
    if (!room.changeBotLevel(id, rawLevel as BotLevel)) throw new ArenaError('Bu bot değiştirilemez.');
  }

  /** Takım maçı lobby: a player picks a team; the host can also move others and bots. */
  setTeam(userId: number, rawId: unknown, rawTeam: unknown) {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby' || room.settings.party !== 'teams') throw new ArenaError('Bu odada takım seçilmiyor.');
    const me = room.find(userId)!;
    const id = rawId ? String(rawId) : me.id;
    if (id !== me.id && room.hostId !== me.id) throw new ArenaError('Başka oyuncuların takımını sadece oda sahibi değiştirebilir.');
    if (!room.setTeam(id, Number(rawTeam), room.hostId === me.id)) throw new ArenaError('Bu takım dolu.');
  }

  /**
   * Open room lobbies anyone can see (OYNA → Açık Odalar): name, game, mode, host and seats.
   * Rooms with a password are listed with a lock; full ones are listed too, marked full.
   */
  listRooms(game?: string) {
    const out = [];
    for (const room of this.rooms.values()) {
      if (room.kind !== 'private' || room.phase !== 'lobby' || !room.code) continue;
      if (game && room.game !== game) continue;
      const host = room.participants.find((p) => p.id === room.hostId);
      if (!host || host.left) continue;
      out.push({
        code: room.code,
        name: room.settings.name ?? '',
        game: room.game,
        party: room.settings.party,
        mode: room.settings.mode,
        variant: room.settings.variant,
        host: { name: host.name, avatar: host.avatar },
        players: room.participants.length,
        humans: room.humans.length,
        maxPlayers: room.settings.maxPlayers,
        locked: !!room.password,
        full: room.participants.length >= room.settings.maxPlayers,
        createdAt: room.startedAt.getTime(),
      });
    }
    return out.sort((a, b) => Number(a.full) - Number(b.full) || b.createdAt - a.createdAt).slice(0, 50);
  }

  kick(userId: number, id: string) {
    const room = this.hostRoom(userId);
    const kicked = room.kick(String(id ?? ''));
    if (kicked === false) throw new ArenaError('Bu oyuncu çıkarılamaz.');
    if (kicked !== null) this.userRoom.delete(kicked);
  }

  /** Everyone in the lobby goes into matchmaking together (they sit next to each other in the queue). */
  private async queueParty(room: Room) {
    const kind = room.settings.party as QueueKind;
    const humans = room.activeHumans;
    if (humans.length > room.settings.maxPlayers) throw new ArenaError('Parti, seçilen maç boyutundan kalabalık.');
    // A party in ranked would meet itself (they queue side by side): ranked is solo only.
    if (QUEUES[kind].ranked && humans.length > 1) throw new ArenaError(RANKED_SOLO);
    if (QUEUES[kind].ranked) {
      for (const p of humans) {
        const unranked = await this.prisma.matchPlayer.count({ where: { userId: p.userId!, match: { ranked: false, gameType: room.game } } });
        if (unranked < UNRANKED_REQUIRED) throw new ArenaError(`${p.name} için dereceli henüz açık değil (${UNRANKED_REQUIRED} derecesiz maç gerekir).`);
      }
    }
    const members = humans.map((p) => ({ user: { id: p.userId!, name: p.name, avatar: p.avatar }, socketId: [...p.sockets][0] }));
    for (const m of members) {
      if (!m.socketId) continue;
      await this.joinQueue(m.user, m.socketId, room.game, kind, room.settings.mode, room.settings.variant, room.settings.maxPlayers);
    }
    return { queued: true };
  }

  /** The caller's private room in the lobby phase, and they must be its host. */
  private hostRoom(userId: number): Room {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby') throw new ArenaError('Oda şu an değiştirilemez.');
    if (room.hostId !== room.find(userId)?.id) throw new ArenaError('Bunu sadece oda sahibi yapabilir.');
    return room;
  }

  startRoom(userId: number, fillBots: boolean) {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby') throw new ArenaError('Maç başlatılamaz.');
    if (room.hostId !== room.find(userId)?.id) throw new ArenaError('Maçı sadece oda sahibi başlatabilir.');
    if (!room.allReady) throw new ArenaError('Herkes hazır olmadan maç başlamaz.');
    const party = room.settings.party;
    this.checkOpen(room.game, 'private');
    if (party !== 'private') this.checkOpen(room.game, party);
    if (party === 'teams') {
      // Takım maçı is played right in the room: empty seats get bots when the host asks for it.
      if (fillBots) room.addBots(TEAM_SIZE * 2);
      room.assignTeams();
      if (!room.teamsReady) throw new ArenaError('Takım maçı için iki takımda da 2 oyuncu olmalı (boş yerlere bot ekleyebilirsin).');
      room.kind = 'teams';
      void this.begin(room);
      return;
    }
    // A lobby with its own bots plays right away with them (no matchmaking).
    if (party !== 'private' && !room.participants.some((p) => p.isBot)) return this.queueParty(room);
    if (party !== 'private') {
      room.kind = party;
      void this.begin(room);
      return;
    }
    if (fillBots) room.addBots(Math.min(room.settings.maxPlayers, Math.max(2, room.participants.length + 1)));
    void this.begin(room);
  }

  /** Match sizes a lobby may pick for what it will play. */
  static partyPlayers(party: PartyKind): number[] {
    if (party === 'teams') return [TEAM_SIZE * 2];
    if (party === 'private') return [2, 3, 4, 5, 6, 7, 8].filter((n) => n <= PRIVATE_MAX_PLAYERS);
    const rules = QUEUES[party];
    return rules.players ?? [rules.maxPlayers];
  }

  /** Piece counts a lobby may pick (empty: fixed by the mode, e.g. royale rounds). */
  static partyModes(party: PartyKind, game = 'jigsaw'): number[] {
    const rules = rulesOf(game);
    if (party === 'private' || party === 'teams') return rules.privateModes;
    if (party === 'royale') return rules.royaleFinals;
    return rules.queueModes(party) ?? [];
  }

  private cleanSettings(raw: Partial<RoomSettings>, base: RoomSettings, game = 'jigsaw', customOk = false): RoomSettings {
    const rules = rulesOf(game);
    const party = (raw.party ?? base.party ?? 'private') as PartyKind;
    if (!PARTY_KINDS.includes(party)) throw new ArenaError('Bilinmeyen mod.');
    // Ranked is always a solo queue, never a room friends can join.
    if (party === 'ranked') throw new ArenaError(RANKED_NO_ROOM);
    // Switching what the lobby plays keeps the other choices when they still fit, else picks a sensible one.
    const sizes = ArenaService.partyPlayers(party);
    let maxPlayers = Number(raw.maxPlayers ?? base.maxPlayers);
    if (!sizes.includes(maxPlayers)) {
      if (raw.maxPlayers !== undefined && raw.party === undefined) throw new ArenaError('Bu oyuncu sayısı seçilemez.');
      maxPlayers = sizes.includes(4) ? 4 : sizes[sizes.length - 1];
    }
    const modes = ArenaService.partyModes(party, game);
    let mode = raw.mode !== undefined ? Number(raw.mode) : base.mode;
    if (modes.length && !modes.includes(mode)) {
      if (raw.mode !== undefined && raw.party === undefined) throw new ArenaError('Bu parça sayısı seçilemez.');
      mode = party === 'royale' ? rules.royaleDefault : modes.includes(rules.defaultMode) ? rules.defaultMode : modes[0];
    }
    const variant = rules.rotate ? (raw.variant ?? base.variant) : 'classic';
    if (!VARIANTS.includes(variant)) throw new ArenaError('Bilinmeyen kural.');
    const picture = raw.picture ?? base.picture;
    const own = picture === 'custom' && customOk && party === 'private';
    if (picture !== 'random' && !own && !(PICTURES as readonly string[]).includes(picture)) throw new ArenaError('Bilinmeyen resim.');
    // Sabotage attacks are jigsaw-only.
    const sabotage = !rules.sabotage ? false : party === 'duel' ? true : party === 'private' || party === 'teams' ? (raw.sabotage !== undefined ? !!raw.sabotage : base.sabotage) : false;
    const name = cleanChat(String(raw.name ?? base.name ?? '').replace(/\s+/g, ' ').trim()).slice(0, ROOM_NAME_MAX);
    return { party, mode, variant, picture, sabotage, maxPlayers, name };
  }

  // ------------------------------------------------------------ solo (daily, rush)

  async startSolo(user: ArenaUser, socketId: string, game: string, kind: SoloKind, variant: Variant) {
    this.checkGame(game);
    if (kind !== 'daily' && kind !== 'rush') throw new ArenaError('Bilinmeyen mod.');
    if (kind === 'daily' && game !== 'jigsaw') throw new ArenaError('Bu oyunun Günün Oyunu kendi ekranında oynanır.');
    this.checkOpen(game, kind);
    if (!VARIANTS.includes(variant)) throw new ArenaError('Bilinmeyen kural.');
    this.leave(user.id);
    const daily = kind === 'daily' ? this.daily(game) : null;
    const room = this.newRoom(
      kind,
      game,
      { party: 'private', mode: daily?.mode ?? 0, variant: daily ? 'classic' : variant, picture: daily?.picture ?? 'random', sabotage: false, maxPlayers: 1 },
      false,
      null,
      daily ? { seed: daily.seed, picture: daily.picture } : null,
    );
    await this.addToRoom(room, user, socketId);
    void this.begin(room);
    return { ok: true };
  }

  // ------------------------------------------------------------ in-match input

  link(userId: number, a: number, b: number) {
    this.userRoom.get(userId)?.link(userId, a, b);
  }

  /** Memory: a card turned up; answers with its face. */
  flip(userId: number, card: number) {
    const room = this.userRoom.get(userId);
    if (!room) throw new ArenaError('Maçta değilsin.');
    const r = room.flip(userId, card);
    if (typeof r === 'string') throw new ArenaError(r);
    return { face: r };
  }

  playStats(userId: number, s: PlayStats) {
    this.userRoom.get(userId)?.setStats(userId, s);
  }

  attack(userId: number, kind: AttackKind) {
    const room = this.userRoom.get(userId);
    if (!room) throw new ArenaError('Maçta değilsin.');
    const error = room.attack(userId, kind);
    if (error) throw new ArenaError(error);
  }

  actions(userId: number, items: unknown) {
    this.userRoom.get(userId)?.recordActions(userId, items);
  }

  watch(userId: number, socketId: string, targetId: string) {
    const room = this.userRoom.get(userId);
    const view = room?.watch(userId, socketId, String(targetId ?? ''));
    if (typeof view === 'string') throw new ArenaError(view);
    if (!view) throw new ArenaError('Bu oyuncu şu an izlenemiyor.');
    return view;
  }

  unwatch(userId: number, socketId: string) {
    this.userRoom.get(userId)?.unwatch(socketId);
  }

  private chatMutes = new Map<number, { until: number; checked: number }>();

  /** Room lobby chat: only rooms with at least two humans (never bot games). */
  async say(userId: number, raw: string) {
    const room = this.userRoom.get(userId);
    if (!room) throw new ArenaError('Bir odada değilsin.');
    const text = cleanChat(String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX));
    if (!text) throw new ArenaError('Mesaj boş.');
    const now = Date.now();
    let m = this.chatMutes.get(userId);
    if (!m || now - m.checked > 30_000) {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { chatMutedUntil: true } });
      m = { until: u?.chatMutedUntil?.getTime() ?? 0, checked: now };
      this.chatMutes.set(userId, m);
    }
    if (m.until > now) throw new ArenaError(`Sohbette ${Math.ceil((m.until - now) / 60_000)} dakika susturuldun.`);
    if (!room.say(userId, text)) throw new ArenaError('Biraz yavaş yaz.');
    return {};
  }

  emote(userId: number, emoji: string) {
    this.userRoom.get(userId)?.emote(userId, String(emoji ?? '').slice(0, 16));
  }

  // ------------------------------------------------------------ connection

  /** Leave whatever the player is in (queue or room). */
  leave(userId: number): void {
    this.leaveQueue(userId);
    const room = this.userRoom.get(userId);
    if (!room) return;
    this.userRoom.delete(userId);
    room.leave(userId);
  }

  disconnected(userId: number, socketId: string): void {
    const keys = this.userQueue.get(userId) ?? [];
    if (keys.some((key) => (this.queues.get(key) ?? []).some((w) => w.socketId === socketId))) this.leaveQueue(userId);
    this.userRoom.get(userId)?.unwatch(socketId);
    this.userRoom.get(userId)?.disconnected(userId, socketId);
  }

  /**
   * The lobby asks whether a running match is waiting for this player (left by reloading or
   * closing the app). Unlike resume() it doesn't bind this socket to the match.
   */
  pendingMatch(userId: number) {
    const room = this.userRoom.get(userId);
    if (!room || room.phase === 'ended' || room.phase === 'lobby') return { inRoom: false as const };
    const p = room.find(userId);
    if (!p || p.left) return { inRoom: false as const };
    return { inRoom: true as const, game: room.game, kind: room.kind };
  }

  /** A (re)connected client asks whether it is still in a match. */
  resume(userId: number, socketId: string) {
    const room = this.userRoom.get(userId);
    if (!room || room.phase === 'ended') return { inRoom: false as const, queued: this.userQueue.has(userId) };
    const p = room.find(userId);
    if (!p || p.left) return { inRoom: false as const, queued: false };
    p.sockets.add(socketId);
    p.disconnectedAt = null;
    room.emitRoom();
    return { inRoom: true as const, ...room.snapshot(userId) };
  }

  // ------------------------------------------------------------ RoomHost

  broadcast(room: Room, event: string, payload: unknown): void {
    for (const p of room.humans) this.send(p, event, payload);
  }

  send(p: Participant, event: string, payload: unknown): void {
    for (const sid of p.sockets) this.io?.to(sid).emit(event, payload);
  }

  toSocket(socketId: string, event: string, payload: unknown): void {
    this.io?.to(socketId).emit(event, payload);
  }

  flag(_room: Room, userId: number | null, detail: string): void {
    flagCheat(this.prisma, userId, 'speed', detail);
  }

  closed(room: Room): void {
    this.forget(room);
  }

  finished(room: Room, standings: Participant[]): void {
    void this.persist(room, standings)
      .catch(async (e) => {
        this.log.error(`Maç kaydedilemedi (${room.kind}): ${e instanceof Error ? e.stack : e}`);
        // Nothing was paid out for this match: the energy it cost goes back.
        await this.refundRoom(room);
        this.broadcast(room, 'match:end', { error: 'Maç sonucu kaydedilemedi.', standings: this.standingsView(room, standings) });
      })
      .finally(() => this.forget(room));
  }

  private async persist(room: Room, standings: Participant[]) {
    const spec = room.spec!;
    const roundsPlayed = room.kind === 'royale' ? spec.round + 1 : 1;
    const royalePieces = room.royaleSizes.slice(0, roundsPlayed).reduce((sum, size) => sum + room.rules.pieceCount(size), 0);
    const rushPieces = Math.max(0, ...standings.map((p) => p.rushPieces));
    const pieceCount = room.kind === 'royale' ? royalePieces : room.kind === 'rush' ? rushPieces : spec.pieceCount;
    // Royale: each player is paid for the rounds they actually played, not the whole match.
    const ownPieces = (p: Participant) =>
      room.kind === 'royale'
        ? room.royaleSizes.slice(0, Math.min(roundsPlayed, (p.knockedOut ? p.knockedOut[0] : spec.round) + 1)).reduce((sum, size) => sum + room.rules.pieceCount(size), 0)
        : room.kind === 'rush'
          ? Math.max(1, p.rushPieces)
          : pieceCount;

    const { matchId, outcomes } = await this.recorder.record({
      gameType: room.game,
      kind: room.kind,
      ranked: room.ranked,
      variant: room.settings.variant,
      roomCode: room.code,
      mode: room.kind === 'royale' ? room.royaleSizes[0] : room.kind === 'rush' ? 0 : room.settings.mode,
      pieceCount,
      seed: spec.seed,
      picture: spec.picture,
      startedAt: room.startedAt,
      endedAt: new Date(),
      rewardPieces: room.kind === 'rush' ? Math.max(1, rushPieces) : pieceCount,
      players: standings.map((p): RecordPlayer & { rewardPieces: number } => ({
        rewardPieces: ownPieces(p),
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        finishTimeMs: this.finishTime(room, p),
        progress: room.kind === 'rush' ? 1 : progressOf(p),
        stats: p.isBot ? undefined : p.stats,
        rewarded: p.isBot ? undefined : p.rewarded,
        placement: room.teamPlace(p),
        team: room.kind === 'teams' ? p.team : null,
      })),
    });
    // Recorded (and paid out where energy was spent): nothing left to refund.
    this.owed.delete(room);
    await this.saveBoardReplays(room, matchId);

    const view = this.standingsView(room, standings);
    for (const p of room.humans) {
      const outcome = outcomes.get(p.userId!) ?? null;
      const extra = await this.soloResults(room, p, matchId, outcome);
      this.send(p, 'match:end', {
        matchId,
        kind: room.kind,
        standings: view,
        me: outcome,
        user: await this.recorder.profile(p.userId!),
        ...extra,
      });
    }
  }

  private finishTime(room: Room, p: Participant): number | null {
    if (room.kind === 'rush') return RUSH_DURATION_MS;
    if (room.kind === 'royale') return p.knockedOut ? null : p.totalMs;
    return p.left ? null : p.finishedAt;
  }

  /** Daily rank / rush best, written next to the match. */
  /**
   * Sudoku/memory: the links the server accepted (with their times) are the whole solve,
   * so the replay is stored here instead of being uploaded by the client. One board only.
   */
  private async saveBoardReplays(room: Room, matchId: number): Promise<void> {
    if (room.game === 'jigsaw' || room.kind === 'royale' || room.kind === 'rush') return;
    const rows = room.humans
      .filter((p) => p.userId !== null && p.actionLog.length > 0)
      .map((p) => {
        const links = p.actionLog.filter((x) => x[1] === 'l').map((x) => [x[0], x[2], x[3]]);
        const durationMs = p.finishedAt ?? (links.length ? (links[links.length - 1][0] as number) : 0);
        return { matchId, userId: p.userId!, durationMs: Math.max(0, Math.round(durationMs)), data: JSON.stringify({ v: 'links', links }) };
      });
    if (rows.length) await this.prisma.matchReplay.createMany({ data: rows, skipDuplicates: true }).catch(() => undefined);
  }

  private async soloResults(room: Room, p: Participant, matchId: number, outcome: PlayerOutcome | null) {
    if (!outcome || p.userId === null) return {};
    const userId = p.userId;
    if (room.kind === 'daily' && p.finishedAt !== null && !p.left) {
      const daily = this.daily(room.game, room.startedAt);
      // Only the day's first paid attempt goes on the board; retries and practice runs never do.
      let counted = false;
      if (p.dailyCounts) {
        try {
          await this.prisma.dailyResult.create({ data: { userId, gameType: room.game, day: daily.day, timeMs: p.finishedAt, matchId } });
          counted = true;
        } catch (e) {
          if (!isUniqueViolation(e)) throw e;
        }
      }
      const mine = await this.prisma.dailyResult.findUnique({ where: { userId_gameType_day: { userId, gameType: room.game, day: daily.day } } });
      // Not on the board: show where this time would have placed.
      const ref = mine?.timeMs ?? p.finishedAt;
      const [better, total] = await Promise.all([
        this.prisma.dailyResult.count({ where: { gameType: room.game, day: daily.day, timeMs: { lt: ref } } }),
        this.prisma.dailyResult.count({ where: { gameType: room.game, day: daily.day } }),
      ]);
      return { daily: { day: daily.day, counted, timeMs: p.finishedAt, bestTimeMs: ref, rank: better + 1, total } };
    }
    if (room.kind === 'rush') {
      const previous = await this.prisma.rushResult.findFirst({
        where: { userId, gameType: room.game },
        orderBy: [{ score: 'desc' }, { pieces: 'desc' }],
      });
      await this.prisma.rushResult.create({ data: { userId, gameType: room.game, score: p.rushSolved, pieces: p.rushPieces, matchId } });
      const best = !previous || p.rushSolved > previous.score || (p.rushSolved === previous.score && p.rushPieces > previous.pieces);
      return { rush: { score: p.rushSolved, pieces: p.rushPieces, personalBest: best, previousBest: previous?.score ?? null } };
    }
    return {};
  }

  private standingsView(room: Room, standings: Participant[]) {
    return standings.map((p, i) => ({
      placement: room.teamPlace(p) ?? i + 1,
      team: room.kind === 'teams' ? p.team : null,
      id: p.id,
      userId: p.userId,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      isBot: p.isBot,
      asPlayer: !!p.posing,
      finishedAt: this.finishTime(room, p),
      progress: progressOf(p),
      left: p.left,
      knockedOut: p.knockedOut ? p.knockedOut[0] : null,
      solved: room.kind === 'rush' ? p.rushSolved : null,
    }));
  }

  // ------------------------------------------------------------ helpers

  private newRoom(
    kind: Room['kind'],
    game: string,
    settings: RoomSettings,
    ranked: boolean,
    code: string | null = null,
    fixed: { seed: number; picture: string } | null = null,
  ): Room {
    const id = randomBytes(6).toString('hex');
    const room = new Room(id, kind, game, settings, ranked, this, code, fixed);
    this.rooms.set(id, room);
    if (code) this.byCode.set(code, room);
    return room;
  }

  /**
   * Starts a room's match. Every player's energy is spent now, at the start, so
   * leaving early still costs it; with none left their match is practice.
   */
  private starting = new WeakSet<Room>();

  private async begin(room: Room) {
    // A double click on start must not take energy twice.
    if (room.phase !== 'lobby' || this.starting.has(room)) return;
    this.starting.add(room);
    const now = new Date();
    try {
      for (const p of room.humans) {
        if (p.userId === null) continue;
        // Hız modu is free practice: no energy, so no XP / gold either (never unlimited rewards).
        if (room.kind === 'rush') {
          p.rewarded = false;
          continue;
        }
        // Günün Oyunu: free, one attempt a day (its rewards come from the day's ranking).
        if (room.kind === 'daily') {
          p.rewarded = true;
          continue;
        }
        // Every other mode (quick, ranked, duel, royale, rooms, teams) costs 1 energy;
        // with none left the match is practice.
        try {
          p.rewarded = await this.prisma.$transaction((tx) => takeEnergy(tx, p.userId!, now));
        } catch {
          p.rewarded = false;
        }
        if (p.rewarded) this.owed.add(room);
      }
      if (room.kind === 'daily') await this.markDailyAttempts(room, now);
      room.start();
    } catch (e) {
      this.log.error(`Maç başlatılamadı (${room.kind}): ${e instanceof Error ? e.stack : e}`);
      this.broadcast(room, 'match:end', { error: 'Beklenmeyen bir hata oluştu.', standings: [] });
      await this.abort(room, true);
    }
  }

  /**
   * Daily puzzle: the first paid attempt of the day is the one that counts, even if it
   * goes badly or is given up. Later attempts (and practice runs without energy) can be
   * played but never reach the leaderboard. Known from this process (dailyStarted) or
   * from the database (a result, or an earlier paid daily match today).
   */
  private async markDailyAttempts(room: Room, now: Date): Promise<void> {
    const day = this.daily(room.game, now).day;
    for (const p of room.humans) {
      if (p.userId === null || !p.rewarded) continue;
      const key = `${p.userId}|${room.game}|${day}`;
      if (this.dailyStarted.has(key)) continue;
      this.dailyStarted.add(key);
      const [result, earlier] = await Promise.all([
        this.prisma.dailyResult.findUnique({ where: { userId_gameType_day: { userId: p.userId, gameType: room.game, day } } }),
        this.prisma.matchPlayer.count({
          where: { userId: p.userId, practice: false, match: { kind: 'daily', gameType: room.game, startedAt: { gte: toInstant(localDate(now)) } } },
        }),
      ]);
      p.dailyCounts = !result && earlier === 0;
    }
    // Yesterday's keys are no use any more.
    for (const key of this.dailyStarted) if (!key.endsWith(`|${day}`)) this.dailyStarted.delete(key);
  }

  /** A match that could not start (or run): energy back, everyone out, room gone. */
  private async abort(room: Room, refund: boolean): Promise<void> {
    if (refund) await this.refundRoom(room);
    room.phase = 'ended';
    this.forget(room);
  }

  /** Gives back the energy a started match took from its players (once per room). */
  private async refundRoom(room: Room): Promise<void> {
    if (!this.owed.delete(room)) return;
    for (const p of room.humans) {
      if (p.userId === null || !p.rewarded) continue;
      p.rewarded = false;
      try {
        // Atomic +1, never above the regular max (bought extra energy is not re-created).
        await this.prisma.user.updateMany({ where: { id: p.userId, energy: { lt: LIVE.economy.energyMax } }, data: { energy: { increment: 1 } } });
      } catch (e) {
        this.log.error(`Enerji iadesi başarısız (kullanıcı ${p.userId}): ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  private async addToRoom(room: Room, user: ArenaUser, socketId: string) {
    const [emotes, look] = await Promise.all([this.ownedEmotes(user.id), this.look(user.id)]);
    const color = PLAYER_COLORS[room.humans.length % PLAYER_COLORS.length];
    // Avatar and cosmetics are read fresh, so changes in the market show in the next room.
    room.addHuman({ id: user.id, name: user.name, avatar: look.avatar ?? user.avatar, emotes, frame: look.frame, table: look.table }, socketId, color);
    this.userRoom.set(user.id, room);
  }

  /** The player's current avatar, frame and table theme (shown to whoever watches their board). */
  private async look(userId: number): Promise<{ avatar: string | null; frame: string | null; table: string | null }> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { avatar: true, frameItemId: true, tableItemId: true } });
    if (!u) return { avatar: null, frame: null, table: null };
    const ids = [u.frameItemId, u.tableItemId].filter((x): x is string => !!x);
    const items = ids.length ? await this.prisma.item.findMany({ where: { id: { in: ids } }, select: { id: true, value: true } }) : [];
    const value = (id: string | null) => items.find((i) => i.id === id)?.value ?? null;
    return { avatar: u.avatar, frame: value(u.frameItemId), table: value(u.tableItemId) };
  }

  private async ownedEmotes(userId: number): Promise<Set<string>> {
    const items = await this.prisma.item.findMany({
      where: { type: 'emote', OR: [{ price: 0, gemPrice: null }, { owners: { some: { userId } } }] },
      select: { value: true },
    });
    return new Set(items.map((i) => i.value));
  }

  private ownRoom(userId: number): Room {
    const room = this.userRoom.get(userId);
    if (!room) throw new ArenaError('Bir odada değilsin.');
    return room;
  }

  private forget(room: Room): void {
    this.keepForRematch(room);
    room.dispose();
    this.rooms.delete(room.id);
    if (room.code) this.byCode.delete(room.code);
    for (const p of room.humans) if (this.userRoom.get(p.userId!) === room) this.userRoom.delete(p.userId!);
  }

  /** A finished match with 2+ real players can be played again by them for a little while. */
  private keepForRematch(room: Room): void {
    if (room.phase !== 'ended' || !REMATCH_KINDS.has(room.kind)) return;
    const humans = room.humans.filter((p) => p.userId !== null);
    if (humans.length < 2) return;
    const now = Date.now();
    for (const [id, r] of this.rematches) if (r.expires < now) this.rematches.delete(id);
    const party: PartyKind = room.kind === 'quick' ? 'private' : room.settings.party;
    this.rematches.set(room.id, {
      game: room.game,
      settings: { ...room.settings, party, picture: room.settings.picture === 'custom' ? 'random' : room.settings.picture, maxPlayers: Math.max(room.settings.maxPlayers, humans.length) },
      password: room.password,
      players: new Set(humans.map((p) => p.userId!)),
      code: null,
      expires: now + REMATCH_MS,
    });
    for (const p of humans) this.lastMatch.set(p.userId!, room.id);
  }

  /**
   * "Rövanş": the first player to ask opens a lobby with the same game and settings; the
   * others from that match are told and get in without the password.
   */
  async rematch(user: ArenaUser, socketId: string) {
    const id = this.lastMatch.get(user.id);
    const r = id ? this.rematches.get(id) : undefined;
    if (!r || r.expires < Date.now() || !r.players.has(user.id)) throw new ArenaError('Rövanş süresi doldu.');
    const open = r.code ? this.byCode.get(r.code) : undefined;
    if (open && open.phase === 'lobby') {
      open.allowed.add(user.id);
      return this.joinRoom(user, socketId, open.code!, undefined);
    }
    this.checkOpen(r.game, r.settings.party);
    const settings = this.cleanSettings(r.settings, r.settings, r.game);
    this.leave(user.id);
    let code = '';
    do code = Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    while (this.byCode.has(code));
    const room = this.newRoom('private', r.game, settings, false, code);
    room.password = r.password;
    for (const uid of r.players) room.allowed.add(uid);
    await this.addToRoom(room, user, socketId);
    r.code = code;
    // Everyone else from the match: a "join the rematch" button (wherever they are in the app).
    for (const uid of r.players) if (uid !== user.id) this.toUser(uid, 'room:rematch', { code, game: r.game, from: user.name });
    return { code };
  }

  /** Every socket of a player on the arena namespace. */
  private toUser(userId: number, event: string, payload: unknown): void {
    this.io?.to('u:' + userId).emit(event, payload);
  }

  /** Closed from the admin panel (maintenance, game or mode switched off). */
  private checkOpen(game: string, mode: string): void {
    const why = closedReason(game, mode);
    if (why) throw new ArenaError(why);
  }

  private checkGame(game: string): void {
    const g = gameById(game);
    if (!g?.available || !GAME_ARENA[g.id]) throw new ArenaError('Bu oyun online oynanamıyor (yakında).');
  }
}

/** Pieces the client builds for a requested size (online pictures are 4:3). */
function gridCount(size: number): number {
  const { cols, rows } = chooseGrid(size, ONLINE_ASPECT);
  return cols * rows;
}

/** Matches whose players may ask for a rematch (not ranked, daily or rush). */
const REMATCH_KINDS: ReadonlySet<string> = new Set(['quick', 'duel', 'royale', 'private', 'teams']);
/** How long after a match "Rövanş" still works. */
const REMATCH_MS = 3 * 60_000;

interface Rematch {
  game: string;
  settings: RoomSettings;
  password: string | null;
  players: Set<number>;
  /** The rematch lobby, once someone opened it. */
  code: string | null;
  expires: number;
}
