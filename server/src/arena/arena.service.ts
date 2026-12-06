import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { takeEnergy } from '../users/energy-store';
import { randomBytes } from 'crypto';
import type { Namespace } from 'socket.io';
import { localDayKey } from '../common/time';
import { MatchRecorder, PlayerOutcome } from '../matches/match-recorder.service';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { UNRANKED_REQUIRED, gameById } from '../users/progression';
import {
  AttackKind,
  DAILY_SIZES,
  GAME_ARENA,
  PICTURES,
  PRIVATE_MAX_PLAYERS,
  PRIVATE_MODES,
  QUEUES,
  QUEUE_KINDS,
  QueueKind,
  ROYALE_ROUNDS,
  RUSH_DURATION_MS,
  SoloKind,
  Variant,
  PARTY_KINDS,
  PartyKind,
  BOT_LEVELS,
  BotLevel,
} from './arena.config';
import { Participant, PlayStats, Room, RoomHost, RoomSettings, progressOf } from './room';
import { ONLINE_ASPECT, PLAYER_COLORS, chooseGrid, subSeed } from './shared';

export interface ArenaUser {
  id: number;
  name: string;
  avatar: string;
}

interface Waiting {
  user: ArenaUser;
  socketId: string;
  joinedAt: number;
}

/** Thrown to the gateway as a readable message. */
export class ArenaError extends Error {}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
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
  private queues = new Map<string, Waiting[]>();
  private userQueue = new Map<number, string>();
  private matchmaker = setInterval(() => this.matchmake(), 1000);

  constructor(
    private prisma: PrismaService,
    private recorder: MatchRecorder,
  ) {}

  attach(io: Namespace): void {
    this.io = io;
  }

  onModuleDestroy(): void {
    clearInterval(this.matchmaker);
    this.rooms.forEach((r) => r.dispose());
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
    return { day, game, seed, mode, picture: PICTURES[(h >>> 0) % PICTURES.length], pieceCount: gridCount(mode) };
  }

  // ------------------------------------------------------------ queues

  async joinQueue(user: ArenaUser, socketId: string, game: string, kind: QueueKind, mode: number | null, variant: Variant, rawPlayers?: number) {
    this.checkGame(game);
    if (!QUEUE_KINDS.includes(kind)) throw new ArenaError('Bilinmeyen mod.');
    if (!VARIANTS.includes(variant)) throw new ArenaError('Bilinmeyen kural.');
    const rules = QUEUES[kind];
    const size = rules.modes ? Number(mode) : ROYALE_ROUNDS[ROYALE_ROUNDS.length - 1];
    if (rules.modes && !rules.modes.includes(size)) throw new ArenaError('Bu modda bu parça sayısı yok.');
    // Match size picked in the lobby; players only meet others who picked the same size.
    const players = rules.players && rawPlayers !== undefined ? Number(rawPlayers) : rules.maxPlayers;
    if (rules.players ? !rules.players.includes(players) : players !== rules.maxPlayers) throw new ArenaError('Bu oyuncu sayısı seçilemez.');
    if (rules.ranked) {
      const unranked = await this.prisma.matchPlayer.count({ where: { userId: user.id, match: { ranked: false, gameType: game } } });
      if (unranked < UNRANKED_REQUIRED) throw new ArenaError(`Dereceli için önce ${UNRANKED_REQUIRED} derecesiz maç oynamalısın.`);
      // Ranked is classic only, so every ladder point means the same thing.
      variant = 'classic';
    }
    this.leave(user.id);
    const key = `${kind}|${game}|${size}|${variant}|${players}`;
    const list = this.queues.get(key) ?? [];
    list.push({ user, socketId, joinedAt: Date.now() });
    this.queues.set(key, list);
    this.userQueue.set(user.id, key);
    this.queueUpdate(key);
    return { key };
  }

  private leaveQueue(userId: number): void {
    const key = this.userQueue.get(userId);
    if (!key) return;
    this.userQueue.delete(userId);
    const list = (this.queues.get(key) ?? []).filter((w) => w.user.id !== userId);
    if (list.length) this.queues.set(key, list);
    else this.queues.delete(key);
    this.queueUpdate(key);
  }

  private matchmake(): void {
    const now = Date.now();
    for (const [key, list] of [...this.queues]) {
      const [kind, game, size, variant, playersRaw] = key.split('|') as [QueueKind, string, string, Variant, string];
      const rules = QUEUES[kind];
      const players = Number(playersRaw) || rules.maxPlayers;
      // Drop waiters whose socket is gone.
      const alive = list.filter((w) => this.io?.sockets.has(w.socketId));
      if (alive.length !== list.length) {
        list.filter((w) => !alive.includes(w)).forEach((w) => this.userQueue.delete(w.user.id));
        if (alive.length) this.queues.set(key, alive);
        else this.queues.delete(key);
      }
      if (!alive.length) continue;
      const oldest = Math.min(...alive.map((w) => w.joinedAt));
      const full = alive.length >= players;
      const waitedEnough = now - oldest >= rules.waitMs && alive.length >= rules.minHumans;
      if (!full && !waitedEnough) {
        this.queueUpdate(key);
        continue;
      }
      const group = alive.slice(0, players);
      const rest = alive.slice(players);
      if (rest.length) this.queues.set(key, rest);
      else this.queues.delete(key);
      group.forEach((w) => this.userQueue.delete(w.user.id));
      void this.startQueuedMatch(kind, game, Number(size), variant, group, players);
    }
  }

  private async startQueuedMatch(kind: QueueKind, game: string, size: number, variant: Variant, group: Waiting[], players: number) {
    const rules = QUEUES[kind];
    const room = this.newRoom(kind, game, { party: kind, mode: size, variant, picture: 'random', sabotage: rules.sabotage, maxPlayers: players }, rules.ranked);
    for (const w of group) await this.addToRoom(room, w.user, w.socketId);
    if (rules.fillBots) room.addBots(Math.min(players, rules.fillTo));
    void this.begin(room);
  }

  private queueUpdate(key: string): void {
    const list = this.queues.get(key) ?? [];
    const [kind, , , , playersRaw] = key.split('|') as [QueueKind, string, string, string, string];
    const rules = QUEUES[kind];
    const oldest = list.length ? Math.min(...list.map((w) => w.joinedAt)) : Date.now();
    const startsInMs = list.length >= rules.minHumans ? Math.max(0, rules.waitMs - (Date.now() - oldest)) : null;
    for (const w of list) {
      this.io?.to(w.socketId).emit('queue:update', {
        kind,
        waiting: list.length,
        needed: rules.minHumans,
        maxPlayers: Number(playersRaw) || rules.maxPlayers,
        players: list.map((x) => ({ name: x.user.name, avatar: x.user.avatar, me: x.user.id === w.user.id })),
        botsFill: rules.fillBots,
        startsInMs,
      });
    }
  }

  // ------------------------------------------------------------ private rooms

  async createRoom(user: ArenaUser, socketId: string, game: string, raw: Partial<RoomSettings>) {
    this.checkGame(game);
    const settings = this.cleanSettings(raw, { party: 'private', mode: 48, variant: 'classic', picture: 'random', sabotage: false, maxPlayers: 4 });
    this.leave(user.id);
    let code = '';
    do code = Array.from(randomBytes(5), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    while (this.byCode.has(code));
    const room = this.newRoom('private', game, settings, false, code);
    await this.addToRoom(room, user, socketId);
    return { code };
  }

  async joinRoom(user: ArenaUser, socketId: string, rawCode: string) {
    const code = String(rawCode ?? '').trim().toUpperCase();
    const room = this.byCode.get(code);
    if (!room) throw new ArenaError('Bu kodla bir oda yok.');
    if (room.phase !== 'lobby' && !room.find(user.id)) throw new ArenaError('Bu odada maç başladı.');
    if (!room.find(user.id) && room.participants.length >= room.settings.maxPlayers) throw new ArenaError('Oda dolu.');
    if (this.userRoom.get(user.id) !== room) this.leave(user.id);
    await this.addToRoom(room, user, socketId);
    return { code };
  }

  updateRoom(userId: number, raw: Partial<RoomSettings>) {
    const room = this.ownRoom(userId);
    if (room.kind !== 'private' || room.phase !== 'lobby') throw new ArenaError('Ayarlar şu an değiştirilemez.');
    if (room.hostId !== room.find(userId)?.id) throw new ArenaError('Ayarları sadece oda sahibi değiştirebilir.');
    const settings = this.cleanSettings(raw, room.settings);
    if (settings.maxPlayers < room.participants.length) throw new ArenaError('Odada bundan fazla oyuncu var; önce birini çıkar.');
    // Ranked is humans only.
    if (settings.party === 'ranked') room.removeBots();
    room.settings = settings;
    room.emitRoom();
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
    if (party === 'private') return [2, 3, 4, 5, 6, 7, 8].filter((n) => n <= PRIVATE_MAX_PLAYERS);
    const rules = QUEUES[party];
    return rules.players ?? [rules.maxPlayers];
  }

  /** Piece counts a lobby may pick (empty: fixed by the mode, e.g. royale rounds). */
  static partyModes(party: PartyKind): number[] {
    return party === 'private' ? PRIVATE_MODES : (QUEUES[party].modes ?? []);
  }

  private cleanSettings(raw: Partial<RoomSettings>, base: RoomSettings): RoomSettings {
    const party = (raw.party ?? base.party ?? 'private') as PartyKind;
    if (!PARTY_KINDS.includes(party)) throw new ArenaError('Bilinmeyen mod.');
    // Switching what the lobby plays keeps the other choices when they still fit, else picks a sensible one.
    const sizes = ArenaService.partyPlayers(party);
    let maxPlayers = Number(raw.maxPlayers ?? base.maxPlayers);
    if (!sizes.includes(maxPlayers)) {
      if (raw.maxPlayers !== undefined && raw.party === undefined) throw new ArenaError('Bu oyuncu sayısı seçilemez.');
      maxPlayers = sizes.includes(4) ? 4 : sizes[sizes.length - 1];
    }
    const modes = ArenaService.partyModes(party);
    let mode = raw.mode !== undefined ? Number(raw.mode) : base.mode;
    if (modes.length && !modes.includes(mode)) {
      if (raw.mode !== undefined && raw.party === undefined) throw new ArenaError('Bu parça sayısı seçilemez.');
      mode = party === 'royale' ? 80 : modes.includes(48) ? 48 : modes[0];
    }
    let variant = raw.variant ?? base.variant;
    if (party === 'ranked') variant = 'classic';
    if (!VARIANTS.includes(variant)) throw new ArenaError('Bilinmeyen kural.');
    const picture = raw.picture ?? base.picture;
    if (picture !== 'random' && !(PICTURES as readonly string[]).includes(picture)) throw new ArenaError('Bilinmeyen resim.');
    const sabotage = party === 'duel' ? true : party === 'private' ? (raw.sabotage !== undefined ? !!raw.sabotage : base.sabotage) : false;
    return { party, mode, variant, picture, sabotage, maxPlayers };
  }

  // ------------------------------------------------------------ solo (daily, rush)

  async startSolo(user: ArenaUser, socketId: string, game: string, kind: SoloKind, variant: Variant) {
    this.checkGame(game);
    if (kind !== 'daily' && kind !== 'rush') throw new ArenaError('Bilinmeyen mod.');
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
    if (!view) throw new ArenaError('Bu oyuncu şu an izlenemiyor.');
    return view;
  }

  unwatch(userId: number, socketId: string) {
    this.userRoom.get(userId)?.unwatch(socketId);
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
    const key = this.userQueue.get(userId);
    if (key && (this.queues.get(key) ?? []).some((w) => w.socketId === socketId)) this.leaveQueue(userId);
    this.userRoom.get(userId)?.unwatch(socketId);
    this.userRoom.get(userId)?.disconnected(userId, socketId);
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

  closed(room: Room): void {
    this.forget(room);
  }

  finished(room: Room, standings: Participant[]): void {
    void this.persist(room, standings)
      .catch((e) => {
        this.log.error(`Maç kaydedilemedi (${room.kind}): ${e instanceof Error ? e.stack : e}`);
        this.broadcast(room, 'match:end', { error: 'Maç sonucu kaydedilemedi.', standings: this.standingsView(room, standings) });
      })
      .finally(() => this.forget(room));
  }

  private async persist(room: Room, standings: Participant[]) {
    const spec = room.spec!;
    const roundsPlayed = room.kind === 'royale' ? spec.round + 1 : 1;
    const royalePieces = room.royaleSizes.slice(0, roundsPlayed).reduce((sum, size) => sum + gridCount(size), 0);
    const rushPieces = Math.max(0, ...standings.map((p) => p.rushPieces));
    const pieceCount = room.kind === 'royale' ? royalePieces : room.kind === 'rush' ? rushPieces : spec.pieceCount;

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
      players: standings.map((p) => ({
        userId: p.userId,
        name: p.name,
        avatar: p.avatar,
        finishTimeMs: this.finishTime(room, p),
        progress: room.kind === 'rush' ? 1 : progressOf(p),
        stats: p.isBot ? undefined : p.stats,
        rewarded: p.isBot ? undefined : p.rewarded,
      })),
    });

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
  private async soloResults(room: Room, p: Participant, matchId: number, outcome: PlayerOutcome | null) {
    if (!outcome || p.userId === null) return {};
    const userId = p.userId;
    if (room.kind === 'daily' && p.finishedAt !== null && !p.left) {
      const daily = this.daily(room.game, room.startedAt);
      let counted = true;
      try {
        await this.prisma.dailyResult.create({ data: { userId, gameType: room.game, day: daily.day, timeMs: p.finishedAt, matchId } });
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        counted = false;
      }
      const mine = await this.prisma.dailyResult.findUnique({ where: { userId_gameType_day: { userId, gameType: room.game, day: daily.day } } });
      const [better, total] = await Promise.all([
        this.prisma.dailyResult.count({ where: { gameType: room.game, day: daily.day, timeMs: { lt: mine!.timeMs } } }),
        this.prisma.dailyResult.count({ where: { gameType: room.game, day: daily.day } }),
      ]);
      return { daily: { day: daily.day, counted, timeMs: p.finishedAt, bestTimeMs: mine!.timeMs, rank: better + 1, total } };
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
      placement: i + 1,
      id: p.id,
      userId: p.userId,
      name: p.name,
      avatar: p.avatar,
      color: p.color,
      isBot: p.isBot,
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
    for (const p of room.humans) {
      if (p.userId === null) continue;
      try {
        p.rewarded = await this.prisma.$transaction((tx) => takeEnergy(tx, p.userId!, now));
      } catch {
        p.rewarded = false;
      }
    }
    room.start();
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
    room.dispose();
    this.rooms.delete(room.id);
    if (room.code) this.byCode.delete(room.code);
    for (const p of room.humans) if (this.userRoom.get(p.userId!) === room) this.userRoom.delete(p.userId!);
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
