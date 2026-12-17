import { LIVE } from '../live/live-config';
import { CATALOG } from '../shop/catalog';
import {
  ATTACKS,
  AttackKind,
  ArenaKind,
  COUNTDOWN_MS,
  MAX_ENERGY,
  PICTURES,
  RECONNECT_GRACE_MS,
  ROYALE_BREAK_MS,
  BOT_LEVELS,
  BotLevel,
  RUSH_DURATION_MS,
  Variant,
  MATCH_MAX_MS,
  TEAM_SIZE,
  graceAfterWinner,
  royaleCut,
  speedSlackMs,
} from './arena.config';
import type { PartyKind } from './arena.config';
import { BOT_PROFILES, BOT_SKILLS, BotSim, PLAYER_COLORS, Rng, randomSeed, subSeed } from './shared';
import { GameRules, MemorySteps, StepTracker, rulesOf } from './games';
import { deckFaces } from '../daily-challenge/board-gen';

export type Phase = 'lobby' | 'countdown' | 'playing' | 'between' | 'ended';

export interface PlayStats {
  moves: number;
  previewUsed: boolean;
  ghostUsed: boolean;
  edgesUsed: boolean;
}

export interface Participant {
  /** Stable id inside the room: "u<userId>" or "b<n>". */
  id: string;
  /** A showcase room's host (a league account): played by a bot, shown as a player. */
  posing?: boolean;
  userId: number | null;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  sockets: Set<string>;
  disconnectedAt: number | null;
  left: boolean;
  /** Emotes this player owns (checked when they send one). */
  emotes: Set<string>;
  bot?: BotSim;
  botSkill: number;
  /** Difficulty picked in the lobby (null: the usual mix). */
  botLevel: BotLevel | null;
  /** Energy was spent when the match started: the result pays XP and gold. */
  rewarded?: boolean;
  /** Cosmetics shown to spectators: frame (CSS) and table theme (CSS or "anim:<id>"). */
  frame: string | null;
  table: string | null;
  tracker?: StepTracker;
  /** ms since the current round started, null while still playing. */
  finishedAt: number | null;
  /** Royale: [round, order within the round] when knocked out. */
  knockedOut: [number, number] | null;
  /** Royale: sum of finishing times over survived rounds. */
  totalMs: number;
  energy: number;
  stats: PlayStats;
  /** Rush: puzzles solved / pieces placed. */
  rushSolved: number;
  rushPieces: number;
  /** Rush: own puzzle (each player runs their own sequence). */
  rushRound: number;
  rushStartsAt: number;
  /** The puzzle this player is on (differs per player only in rush). */
  currentSpec: RoundSpec | null;
  /** Links waiting for the clock (sent during the countdown or faster than the speed limit). */
  pendingLinks: [number, number][];
  /** This puzzle's moves in replay form ([t, kind, ...args]), relayed to spectators. */
  actionLog: SpecItem[];
  /** Private room lobby: the player pressed "Hazır" (bots and the host always count as ready). */
  ready: boolean;
  /** Join order inside the room (last tie-break in the standings). */
  seq: number;
  /** Epoch ms when the current round was finished (tie-break for equal times). */
  finishStamp: number | null;
  /** Emote rate limit (token bucket). */
  emoteTokens: number;
  emoteAt: number;
  /** Room chat rate limit (token bucket). */
  chatTokens: number;
  chatAt: number;
  /** Daily puzzle: this is the player's first paid attempt today, so it goes on the leaderboard. */
  dailyCounts?: boolean;
  /** Takım maçı: 0 (A) or 1 (B); null in every other mode. */
  team: number | null;
}

/** One move as the client's replay format encodes it: [ms, 'd'|'r'|'e'|'s', ...numbers]. */
export type SpecItem = [number, string, ...number[]];

/** What a round looks like to the client: everyone builds the same puzzle from it. */
export interface RoundSpec {
  round: number;
  seed: number;
  mode: number;
  pieceCount: number;
  picture: string;
  variant: Variant;
}

export interface RoomSettings {
  /** What the lobby will play (see PARTY_KINDS). */
  party: PartyKind;
  mode: number;
  variant: Variant;
  /** A picture id, or 'random'. */
  picture: string;
  sabotage: boolean;
  maxPlayers: number;
  /** Room name shown in the open rooms list (empty: "<host> odası"). */
  name?: string;
}

/** How the room talks to the outside world (sockets, database). */
export interface RoomHost {
  broadcast(room: Room, event: string, payload: unknown): void;
  send(p: Participant, event: string, payload: unknown): void;
  /** One socket (spectators). */
  toSocket(socketId: string, event: string, payload: unknown): void;
  /** The match is over: persist it and tell everyone their result. */
  finished(room: Room, standings: Participant[]): void;
  /** No humans left in a lobby: forget the room. */
  closed(room: Room): void;
  /** A showcase room's host starts the match (every player in it is ready). */
  showcaseStart?(room: Room): void;
  /** A player sent something only a cheat can (links faster than the speed limit). */
  flag?(room: Room, userId: number | null, detail: string): void;
}

const TICK_MS = 250;
/** Showcase room: the host starts this long after every guest is ready (sooner when full). */
const SHOWCASE_START_MS = 6_000;
const SHOWCASE_START_FULL_MS = 3_000;
/** Links that arrive before the round's clock starts (clock skew); more is junk. */
const MAX_PENDING_LINKS = 400;
/** Emotes: a burst of this many, then one per EMOTE_REFILL_MS. */
const EMOTE_BURST = 3;
const EMOTE_REFILL_MS = 1500;
/** Room chat: a burst of this many lines, then one per CHAT_REFILL_MS; the last CHAT_KEEP lines are kept. */
const CHAT_BURST = 4;
const CHAT_REFILL_MS = 2500;
const CHAT_KEEP = 30;
export const CHAT_MAX = 200;

export interface RoomChatLine { id: number; pid: string; name: string; avatar: string; text: string; at: number }
/** Moves kept per puzzle for spectators (same cap as a replay). */
const MAX_ACTION_LOG = 20_000;
const ACTION_KINDS: Record<string, number> = { d: 3, r: 2, e: 0, s: 2 };

function validItem(x: unknown): x is SpecItem {
  if (!Array.isArray(x) || typeof x[0] !== 'number' || typeof x[1] !== 'string') return false;
  const args = ACTION_KINDS[x[1]];
  if (args === undefined || x.length !== args + 2) return false;
  return x.every((v, i) => i === 1 || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7));
}

/** Market cosmetics bots may wear (anything that is sold, not season-only). */
const BOT_FRAMES = CATALOG.filter((i) => i.type === 'frame' && (i.price > 0 || i.gemPrice)).map((i) => i.value);
const BOT_TABLES = CATALOG.filter((i) => i.type === 'table' && (i.price > 0 || i.gemPrice)).map((i) => i.value);

export class Room {
  readonly participants: Participant[] = [];
  phase: Phase = 'lobby';
  /** Private room password (never sent to clients); null = open. */
  password: string | null = null;
  /** Private room: the host's own picture (a JPEG/WebP data URL), only in memory. */
  customPicture: string | null = null;
  /** Bumped on every new custom picture, so clients know to fetch it again. */
  pictureVer = 0;
  /** Users let in without the password (invited friends). */
  allowed = new Set<number>();
  /** Last time this room was shared to the global chat. */
  sharedAt = 0;
  /** Lobby chat, newest last (humans only, never bot rooms). */
  chat: RoomChatLine[] = [];
  private chatSeq = 1;
  hostId: string | null = null;
  /** Showcase room on the Oyun Odaları list: a league account holds it until a real player joins. */
  showcase = false;
  /** Showcase room: when its host starts the match (everyone in it is ready); null = not yet. */
  autoStartAt: number | null = null;
  private autoStartTimer?: ReturnType<typeof setTimeout>;

  /** Showcase room: the host starts a few seconds after every guest is ready. */
  private checkAutoStart(): void {
    const ok = this.showcase && this.phase === 'lobby' && this.humans.length > 0 && this.humans.every((p) => p.ready);
    if (ok && !this.autoStartTimer) {
      const full = this.participants.length >= this.settings.maxPlayers;
      const ms = full ? SHOWCASE_START_FULL_MS : SHOWCASE_START_MS;
      this.autoStartAt = Date.now() + ms;
      this.autoStartTimer = setTimeout(() => {
        this.autoStartTimer = undefined;
        this.autoStartAt = null;
        if (this.showcase && this.phase === 'lobby' && this.humans.length && this.humans.every((p) => p.ready)) this.host.showcaseStart?.(this);
        else this.emitRoom();
      }, ms);
    } else if (!ok && this.autoStartTimer) {
      clearTimeout(this.autoStartTimer);
      this.autoStartTimer = undefined;
      this.autoStartAt = null;
    }
  }
  spec: RoundSpec | null = null;
  roundStartsAt = 0;
  startedAt = new Date();
  /** Epoch ms when the current round is force-closed (after the first finisher, or rush time-out). */
  deadline: number | null = null;
  /** Set when the first player finishes: the others' time runs out then (shown on their screens). */
  graceEndsAt: number | null = null;
  private timer?: ReturnType<typeof setInterval>;
  private pending: ReturnType<typeof setTimeout>[] = [];
  private botCounter = 0;
  private seqCounter = 0;
  private readonly rng = new Rng(randomSeed());

  constructor(
    readonly id: string,
    /** A party lobby that starts with its own bots plays the chosen mode right in the room. */
    public kind: ArenaKind,
    readonly game: string,
    public settings: RoomSettings,
    readonly ranked: boolean,
    private host: RoomHost,
    readonly code: string | null = null,
    /** Daily puzzle: fixed seed/picture for everyone. */
    private fixed: { seed: number; picture: string } | null = null,
  ) {
    this.rules = rulesOf(game);
  }

  /** What a step is in this room's game, board sizes, bot pace. */
  readonly rules: GameRules;

  // ------------------------------------------------------------ membership

  get humans(): Participant[] {
    return this.participants.filter((p) => !p.isBot);
  }

  get activeHumans(): Participant[] {
    return this.humans.filter((p) => !p.left);
  }

  find(userId: number): Participant | undefined {
    return this.participants.find((p) => p.userId === userId);
  }

  addHuman(
    user: { id: number; name: string; avatar: string; emotes: Set<string>; frame?: string | null; table?: string | null },
    socketId: string | null,
    color: string,
  ): Participant {
    const existing = this.find(user.id);
    if (existing) {
      if (socketId) existing.sockets.add(socketId);
      existing.disconnectedAt = null;
      existing.left = false;
      if (this.chat.length) this.host.send(existing, 'room:chatlog', this.chat);
      return existing;
    }
    const p = this.blank(`u${user.id}`, user.id, user.name, user.avatar, color, false);
    p.emotes = user.emotes;
    p.frame = user.frame ?? null;
    p.table = user.table ?? null;
    if (socketId) p.sockets.add(socketId);
    this.participants.push(p);
    if (this.isTeams) p.team = this.openTeam();
    if (!this.hostId) this.hostId = p.id;
    this.emitRoom();
    if (this.chat.length) this.host.send(p, 'room:chatlog', this.chat);
    return p;
  }

  /** Showcase room: its host is a league account (played as a bot once a real player starts the match). */
  addHostBot(name: string, avatar: string, frame: string | null): Participant {
    const n = this.botCounter++;
    const p = this.blank(`b${n}`, null, name, avatar, PLAYER_COLORS[1 % PLAYER_COLORS.length], true);
    p.botSkill = BOT_SKILLS[n % BOT_SKILLS.length];
    p.frame = frame;
    p.posing = true;
    this.participants.push(p);
    if (this.isTeams) p.team = this.openTeam();
    this.hostId = p.id;
    this.showcase = true;
    this.emitRoom();
    return p;
  }

  addBots(upTo: number, prefer: string[] = []): void {
    const used = new Set(this.participants.map((p) => p.name));
    const profiles = BOT_PROFILES.filter((b) => !used.has(b.name));
    while (this.participants.length < upTo && profiles.length) {
      // The bots the queue screen already showed come first, in the order they "joined".
      const want = prefer.find((name) => profiles.some((b) => b.name === name));
      if (want) prefer = prefer.filter((n) => n !== want);
      const at = want ? profiles.findIndex((b) => b.name === want) : Math.floor(this.rng.next() * profiles.length);
      const profile = profiles.splice(at, 1)[0];
      const n = this.botCounter++;
      const p = this.blank(`b${n}`, null, profile.name, profile.avatar, profile.color, true);
      p.botSkill = BOT_SKILLS[n % BOT_SKILLS.length];
      // Bots dress up too: a frame and a table theme from the market.
      p.frame = BOT_FRAMES.length ? this.rng.pick(BOT_FRAMES) : null;
      p.table = BOT_TABLES.length ? this.rng.pick(BOT_TABLES) : null;
      this.participants.push(p);
      if (this.isTeams) p.team = this.openTeam();
    }
    this.emitRoom();
  }

  // ------------------------------------------------------------ private room lobby

  /** Bots and the host never hold the room up. */
  isReady(p: Participant): boolean {
    return p.isBot || p.id === this.hostId || p.ready;
  }

  get allReady(): boolean {
    return this.participants.every((p) => this.isReady(p));
  }

  // ------------------------------------------------------------ teams (2v2)

  /** The lobby plays a team match, or the match running is one. */
  get isTeams(): boolean {
    return this.kind === 'teams' || this.settings.party === 'teams';
  }

  teamOf(t: number): Participant[] {
    return this.participants.filter((p) => p.team === t);
  }

  /** The team with a free seat (fewer players; A first). */
  private openTeam(): number {
    return this.teamOf(1).length < this.teamOf(0).length ? 1 : 0;
  }

  /** Lobby switched to / away from a team match: everyone gets a team, or none. */
  assignTeams(): void {
    if (!this.isTeams) {
      for (const p of this.participants) p.team = null;
      return;
    }
    for (const p of this.participants) if (p.team !== 0 && p.team !== 1) p.team = null;
    for (const p of this.participants) {
      if (p.team !== null && this.teamOf(p.team).filter((x) => x.seq < p.seq).length >= TEAM_SIZE) p.team = null;
    }
    for (const p of this.participants) if (p.team === null) p.team = this.openTeam();
  }

  /** Moves a player (or a bot) to a team; false when that team is full. */
  setTeam(id: string, team: number, swapHumans = false): boolean {
    const p = this.participants.find((x) => x.id === id);
    if (!p || this.phase !== 'lobby' || !this.isTeams || (team !== 0 && team !== 1)) return false;
    if (p.team === team) return true;
    const there = this.teamOf(team);
    if (there.length >= TEAM_SIZE) {
      // A full team: trade places with one of its bots (the host may also trade with a player).
      const other = there.find((x) => x.isBot) ?? (swapHumans ? there[there.length - 1] : undefined);
      if (!other) return false;
      other.team = p.team;
    }
    p.team = team;
    this.emitRoom();
    return true;
  }

  /** Both teams full (TEAM_SIZE each): the match can start. */
  get teamsReady(): boolean {
    return this.teamOf(0).length === TEAM_SIZE && this.teamOf(1).length === TEAM_SIZE;
  }

  /** A team is done when every player of it still in the match has finished. */
  private teamDone(t: number): boolean {
    const active = this.teamOf(t).filter((p) => !p.left);
    return active.length > 0 && active.every((p) => p.finishedAt !== null);
  }

  /** Team order, best first: finished teams by their slower player, then by mean progress. */
  teamOrder(): number[] {
    const time = (t: number) => (this.teamDone(t) ? Math.max(...this.teamOf(t).filter((p) => !p.left).map((p) => p.finishedAt!)) : null);
    const prog = (t: number) => {
      const m = this.teamOf(t);
      return m.length ? m.reduce((s, p) => s + (p.left ? 0 : progressOf(p)), 0) / m.length : 0;
    };
    return [0, 1].sort((a, b) => {
      const ta = time(a), tb = time(b);
      if (ta !== null && tb !== null) return ta - tb || a - b;
      if (ta !== null) return -1;
      if (tb !== null) return 1;
      return prog(b) - prog(a) || a - b;
    });
  }

  setReady(userId: number, ready: boolean): void {
    const p = this.find(userId);
    if (!p || this.phase !== 'lobby') return;
    p.ready = ready;
    this.emitRoom();
  }

  /** Lobby switched to a queue mode: matchmaking brings its own bots. */
  removeBots(): void {
    if (this.phase !== 'lobby') return;
    for (let i = this.participants.length - 1; i >= 0; i--) if (this.participants[i].isBot) this.participants.splice(i, 1);
  }

  /** Host: one more bot in a free seat. */
  addOneBot(level: BotLevel = 'normal'): boolean {
    const before = this.participants.length;
    if (before >= this.settings.maxPlayers) return false;
    this.addBots(before + 1);
    if (this.participants.length === before) return false;
    this.setBotLevel(this.participants[this.participants.length - 1], level);
    this.emitRoom();
    return true;
  }

  /** Host: change one lobby bot's difficulty. */
  changeBotLevel(id: string, level: BotLevel): boolean {
    const p = this.participants.find((x) => x.id === id);
    if (!p || !p.isBot || this.phase !== 'lobby') return false;
    this.setBotLevel(p, level);
    this.emitRoom();
    return true;
  }

  private setBotLevel(p: Participant, level: BotLevel): void {
    p.botLevel = level;
    p.botSkill = BOT_LEVELS[level];
  }

  /** Royale round sizes (the lobby's piece choice is the last round). */
  get royaleSizes(): number[] {
    return this.rules.royaleRounds(this.settings.mode);
  }

  /** Host: remove a bot, or send a player out of the lobby. Returns the kicked user's id. */
  kick(id: string): number | null | false {
    const p = this.participants.find((x) => x.id === id);
    if (!p || p.id === this.hostId || this.phase !== 'lobby') return false;
    this.participants.splice(this.participants.indexOf(p), 1);
    if (!p.isBot) this.host.send(p, 'room:kicked', {});
    p.sockets.clear();
    this.emitRoom();
    return p.userId;
  }

  /** A player leaves on purpose (or their reconnect grace ran out). */
  leave(userId: number): void {
    const p = this.find(userId);
    if (!p) return;
    p.sockets.clear();
    if (this.phase === 'lobby') {
      this.participants.splice(this.participants.indexOf(p), 1);
      if (this.hostId === p.id) this.hostId = this.humans[0]?.id ?? null;
      // A showcase room stays open with its host when the last guest leaves.
      if (!this.humans.length && !this.showcase) return this.close();
      this.emitRoom();
      return;
    }
    if (this.phase === 'ended') return;
    this.markLeft(p);
    this.emitRoom();
    this.checkRoundOver();
  }

  /**
   * The player is out of the running match. In royale that is a knock-out: they sit
   * below everyone dropped in the same round and never count as a survivor.
   */
  private markLeft(p: Participant): void {
    if (p.left) return;
    p.left = true;
    p.pendingLinks = [];
    if (this.kind === 'royale' && !p.knockedOut && this.phase !== 'lobby') {
      const round = (this.spec?.round ?? 0) + (this.phase === 'between' ? 1 : 0);
      const already = this.participants.filter((x) => x.knockedOut && x.knockedOut[0] === round).length;
      p.knockedOut = [round, 1000 + already];
    }
  }

  disconnected(userId: number, socketId: string): void {
    const p = this.find(userId);
    if (!p) return;
    p.sockets.delete(socketId);
    if (p.sockets.size) return;
    if (this.phase === 'lobby') return this.leave(userId);
    p.disconnectedAt = Date.now();
  }

  // ------------------------------------------------------------ flow

  start(): void {
    if (this.phase !== 'lobby') return;
    this.startedAt = new Date();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.beginRound(0);
  }

  private beginRound(round: number): void {
    const size = this.kind === 'royale' ? this.royaleSizes[Math.min(round, this.royaleSizes.length - 1)] : this.kind === 'rush' ? this.rules.rushSizes[0] : this.settings.mode;
    this.spec = this.makeSpec(round, size);
    this.roundStartsAt = Date.now() + COUNTDOWN_MS;
    // No clock after the first finisher any more: a round ends when all but one have finished
    // (idle players are dropped by the client's AFK rule). The cap only stops a stuck room.
    this.deadline = this.roundStartsAt + (this.kind === 'rush' ? RUSH_DURATION_MS : MATCH_MAX_MS);
    this.graceEndsAt = null;
    this.phase = 'countdown';
    // Back in play (royale's next round): no more watching the rivals' boards.
    if (this.noPeeking()) for (const p of this.alive()) for (const sid of p.sockets) this.unwatch(sid);
    for (const p of this.alive()) this.prepare(p, this.spec, this.roundStartsAt);
    this.later(COUNTDOWN_MS, () => {
      if (this.phase !== 'countdown') return;
      this.phase = 'playing';
      this.emitRoom();
    });
    this.host.broadcast(this, 'match:round', this.roundPayload(this.spec, this.roundStartsAt));
    this.emitRoom();
  }

  private makeSpec(round: number, size: number): RoundSpec {
    const seed = this.fixed?.seed ?? randomSeed();
    const picture = this.fixed?.picture ?? (this.settings.picture === 'random' ? this.rng.pick(PICTURES) : this.settings.picture);
    const variant = this.rules.rotate ? this.settings.variant : 'classic';
    return { round, seed, mode: size, pieceCount: this.rules.pieceCount(size), picture, variant };
  }

  private prepare(p: Participant, spec: RoundSpec, startsAt: number): void {
    p.tracker = this.rules.tracker(spec.seed, spec.mode);
    p.finishedAt = null;
    p.finishStamp = null;
    p.rushStartsAt = startsAt;
    p.currentSpec = spec;
    p.pendingLinks = [];
    p.actionLog = [];
    this.toWatchers(p, 'spec:reset', { id: p.id, spec: this.publicSpec(spec) });
    if (p.isBot) {
      const botRng = new Rng(subSeed(spec.seed, 100 + this.participants.indexOf(p)));
      // Royale and later rounds: bots get a little faster so finals stay tense.
      const speed = this.kind === 'royale' ? Math.max(0.8, 1 - spec.round * 0.05) : 1;
      p.bot = new BotSim(botRng, p.tracker.total, p.botSkill, speed, this.rules.botSeconds(p.tracker.total, spec.mode));
    }
  }

  /** A round as the clients see it: a memory deck's seed stays on the server. */
  private publicSpec(spec: RoundSpec): RoundSpec {
    return this.rules.secretBoard ? { ...spec, seed: 0 } : spec;
  }

  /**
   * Watching a rival before your own board is done: never in the competitive modes, and in
   * sudoku/memory never at all (everyone has the same board, so it would show the answers).
   */
  private noPeeking(): boolean {
    // Every mode (2026-12-12): watching a rival mid-race is copying; boards open once you are done.
    return true;
  }

  private roundPayload(spec: RoundSpec, startsAt: number) {
    return {
      ...this.publicSpec(spec),
      startsAt,
      serverNow: Date.now(),
      endsAt: this.kind === 'rush' ? this.deadline : null,
      graceEndsAt: this.graceEndsAt,
      // Memory: every card is shown for 2 s before the countdown (only when there is a countdown).
      preview: this.game === 'memory' && startsAt - Date.now() > 3_000 ? deckFaces(spec.seed, spec.mode) : undefined,
      kind: this.kind,
      game: this.game,
      rounds: this.kind === 'royale' ? this.royaleSizes.length : 1,
    };
  }

  private tick(): void {
    const now = Date.now();

    // Reconnect grace ran out → the player is out of the match.
    for (const p of this.humans) {
      if (!p.left && p.disconnectedAt !== null && now - p.disconnectedAt > RECONNECT_GRACE_MS) {
        this.markLeft(p);
        this.emitRoom();
      }
    }

    if (this.phase === 'playing') {
      for (const p of this.humans) if (p.pendingLinks.length) this.drain(p);
      const elapsed = now - this.roundStartsAt;
      for (const p of this.alive()) {
        if (!p.bot || p.finishedAt !== null) continue;
        const taken = p.bot.update(elapsed);
        if (!taken) continue;
        this.sendProgress(p);
        if (this.settings.sabotage) this.maybeBotAttack(p, taken);
        if (p.bot.finishedAt !== null) this.markFinished(p, p.bot.finishedAt);
      }
      if (this.deadline !== null && now >= this.deadline) return this.closeRound(true);
    }
    this.checkRoundOver();
  }

  // ------------------------------------------------------------ player input

  /**
   * A merge reported by the player's engine; validated by the union-find tracker.
   * Links sent a moment before the server's clock starts (clock skew) wait in a short
   * queue. A merge that would beat the human speed limit (MIN_MS_PER_STEP on average,
   * plus a little slack) is ignored: only a cheat gets there. Repeats of links the
   * server already has are harmless ('same'), so a reconnecting client may resend them.
   */
  link(userId: number, a: number, b: number): void {
    const p = this.find(userId);
    if (!p || p.left || p.finishedAt !== null || !p.tracker || p.knockedOut) return;
    // Memory turns are decided by flip(): the client only learns the cards from the server.
    if (p.tracker instanceof MemorySteps) return;
    if (p.pendingLinks.length >= MAX_PENDING_LINKS) return;
    p.pendingLinks.push([a, b]);
    this.drain(p);
  }

  /** Applies queued links once the clock runs; links faster than the speed limit are dropped. */
  private drain(p: Participant): void {
    if (this.phase !== 'playing') return;
    while (p.pendingLinks.length && p.tracker && p.finishedAt === null && !p.left && !p.knockedOut) {
      const startsAt = this.kind === 'rush' ? p.rushStartsAt : this.roundStartsAt;
      const elapsed = Date.now() - startsAt;
      if (elapsed < 0) return;
      const [a, b] = p.pendingLinks.shift()!;
      if ((p.tracker.steps + 1) * this.rules.minMsPerStep > elapsed + speedSlackMs(p.tracker.total)) {
        this.host.flag?.(this, p.userId, this.game + ' ' + this.kind + ': step ' + (p.tracker.steps + 1) + '/' + p.tracker.total + ' at ' + Math.round(elapsed / 1000) + ' s');
        continue;
      }
      const gained = p.tracker.apply(a, b);
      if (gained > 0 && this.game !== 'jigsaw' && p.actionLog.length < MAX_ACTION_LOG) {
        const item: SpecItem = [Math.round(elapsed), 'l', a, b];
        p.actionLog.push(item);
        this.toWatchers(p, 'spec:actions', { id: p.id, items: [item] });
      }
      if (gained > 0) {
        if (this.settings.sabotage) p.energy = Math.min(MAX_ENERGY, p.energy + gained);
        this.sendProgress(p);
      }
      if (p.tracker.done) return this.markFinished(p, elapsed);
    }
  }

  /**
   * Memory: the player turns a card up. Returns its face (or an error text). The second
   * card of a turn decides it here: a pair is a step, two different cards a mistake.
   */
  flip(userId: number, card: number): number | string {
    const p = this.find(userId);
    if (!p || p.left || p.finishedAt !== null || p.knockedOut || !(p.tracker instanceof MemorySteps)) return 'Şu an kart açamazsın.';
    if (this.phase !== 'playing') return 'Maç henüz başlamadı.';
    const startsAt = this.kind === 'rush' ? p.rushStartsAt : this.roundStartsAt;
    const elapsed = Date.now() - startsAt;
    if (elapsed < 0) return 'Maç henüz başlamadı.';
    const tracker = p.tracker;
    // A pair faster than a human could find it: only a cheat gets there.
    if (tracker.completesPair(card) && (tracker.steps + 1) * this.rules.minMsPerStep > elapsed + speedSlackMs(tracker.total)) {
      this.host.flag?.(this, p.userId, this.game + ' ' + this.kind + ': pair ' + (tracker.steps + 1) + '/' + tracker.total + ' at ' + Math.round(elapsed / 1000) + ' s');
      return 'Çok hızlı.';
    }
    const r = tracker.flip(card);
    if (typeof r === 'string') return r;
    if (r.gained > 0 && r.pair) {
      if (p.actionLog.length < MAX_ACTION_LOG) {
        // The face goes with the pair: watchers and the replay show it without the deck.
        const item: SpecItem = [Math.round(elapsed), 'l', r.pair[0], r.pair[1], r.face];
        p.actionLog.push(item);
        this.toWatchers(p, 'spec:actions', { id: p.id, items: [item] });
      }
      this.sendProgress(p);
      if (tracker.done) this.markFinished(p, elapsed);
    }
    return r.face;
  }

  /** Memory pairs this player found so far, with their faces (a reloaded board rebuilds from them). */
  foundPairs(userId: number): [number, number, number][] {
    const p = this.find(userId);
    if (!p || !(p.tracker instanceof MemorySteps)) return [];
    return p.actionLog.filter((x) => x[1] === 'l' && x.length === 5).map((x) => [x[2], x[3], x[4]] as [number, number, number]);
  }

  setStats(userId: number, stats: PlayStats): void {
    const p = this.find(userId);
    if (!p) return;
    p.stats = {
      moves: Math.max(p.stats.moves, Math.min(1_000_000, Math.floor(Number(stats.moves) || 0))),
      previewUsed: p.stats.previewUsed || !!stats.previewUsed,
      ghostUsed: p.stats.ghostUsed || !!stats.ghostUsed,
      edgesUsed: p.stats.edgesUsed || !!stats.edgesUsed,
    };
  }

  attack(userId: number, kind: AttackKind): string | null {
    if (!this.settings.sabotage) return 'Bu maçta sabotaj kapalı.';
    if (!(kind in ATTACKS)) return 'Bilinmeyen saldırı.';
    const p = this.find(userId);
    if (!p || this.phase !== 'playing' || p.finishedAt !== null) return 'Şu an saldıramazsın.';
    if (p.energy < LIVE.economy.attackCost) return 'Enerjin yetmiyor.';
    const target = this.attackTarget(p);
    if (!target) return 'Saldıracak rakip yok.';
    p.energy -= LIVE.economy.attackCost;
    this.deliverAttack(p, target, kind);
    return null;
  }

  // ------------------------------------------------------------ spectating

  /** Target participant id → sockets watching that board. */
  private watchers = new Map<string, Set<string>>();

  /** A player's own moves, kept for this puzzle and passed on to whoever watches them. */
  recordActions(userId: number, items: unknown): void {
    const p = this.find(userId);
    // Sudoku/memory moves are logged by the server itself (only what it accepted).
    if (!p || p.left || !p.currentSpec || !Array.isArray(items) || this.game !== 'jigsaw') return;
    const room = MAX_ACTION_LOG - p.actionLog.length;
    if (room <= 0) return;
    const add = items.slice(0, Math.min(200, room)).filter(validItem);
    if (!add.length) return;
    p.actionLog.push(...add);
    this.toWatchers(p, 'spec:actions', { id: p.id, items: add });
  }

  /** Start watching another participant's board: their puzzle and every move so far. */
  watch(userId: number, socketId: string, targetId: string): { id: string; spec: RoundSpec; items: SpecItem[]; isBot: boolean } | string | null {
    const me = this.find(userId);
    const target = this.participants.find((p) => p.id === targetId);
    if (!me || !target || target === me || !target.currentSpec) return null;
    // Competitive modes: no peeking at a rival's board while still racing yourself.
    const done = me.finishedAt !== null || !!me.knockedOut || me.left || this.phase === 'ended';
    // Team match: your teammate's board is always open to you (only rivals are hidden).
    const teammate = this.kind === 'teams' && me.team !== null && me.team === target.team;
    if (this.noPeeking() && !done && !teammate) return 'Rakipleri ancak kendi bulmacanı bitirince izleyebilirsin.';
    this.unwatch(socketId);
    let set = this.watchers.get(target.id);
    if (!set) this.watchers.set(target.id, (set = new Set()));
    set.add(socketId);
    return { id: target.id, spec: this.publicSpec(target.currentSpec), items: target.actionLog, isBot: target.isBot };
  }

  unwatch(socketId: string): void {
    for (const set of this.watchers.values()) set.delete(socketId);
  }

  private toWatchers(p: Participant, event: string, payload: unknown): void {
    for (const sid of this.watchers.get(p.id) ?? []) this.host.toSocket(sid, event, payload);
  }

  emote(userId: number, emoji: string): void {
    const p = this.find(userId);
    if (!p || !p.emotes.has(emoji)) return;
    const now = Date.now();
    p.emoteTokens = Math.min(EMOTE_BURST, p.emoteTokens + (now - p.emoteAt) / EMOTE_REFILL_MS);
    p.emoteAt = now;
    if (p.emoteTokens < 1) return;
    p.emoteTokens -= 1;
    this.host.broadcast(this, 'match:emote', { id: p.id, emoji });
  }

  /** One chat line from a human in the room; false when rate-limited. */
  say(userId: number, text: string): boolean {
    const p = this.find(userId);
    if (!p || p.isBot || p.left) return false;
    const now = Date.now();
    p.chatTokens = Math.min(CHAT_BURST, p.chatTokens + (now - p.chatAt) / CHAT_REFILL_MS);
    p.chatAt = now;
    if (p.chatTokens < 1) return false;
    p.chatTokens -= 1;
    const line: RoomChatLine = { id: this.chatSeq++, pid: p.id, name: p.name, avatar: p.avatar, text, at: now };
    this.chat.push(line);
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
    this.host.broadcast(this, 'room:chat', line);
    return true;
  }

  // ------------------------------------------------------------ finishing

  private markFinished(p: Participant, elapsed: number): void {
    if (p.finishedAt !== null) return;
    if (this.kind === 'rush') return this.rushSolved(p);
    p.finishedAt = Math.round(elapsed);
    p.finishStamp = Date.now();
    p.totalMs += p.finishedAt;
    // The first finisher starts the clock for everyone else (everyone sees how long is left).
    if (this.graceEndsAt === null && this.kind !== 'teams') {
      this.graceEndsAt = Date.now() + graceAfterWinner(p.finishedAt);
      this.deadline = Math.min(this.deadline ?? Infinity, this.graceEndsAt);
    }
    this.host.broadcast(this, 'match:finished', { id: p.id, finishedAt: p.finishedAt, round: this.spec?.round ?? 0, endsAt: this.graceEndsAt });
    this.checkRoundOver();
  }

  /** Rush: next puzzle right away for this player. */
  private rushSolved(p: Participant): void {
    p.rushSolved++;
    p.rushPieces += p.tracker?.pieceCount ?? 0;
    p.rushRound++;
    const sizes = this.rules.rushSizes;
    const size = sizes[Math.min(p.rushRound, sizes.length - 1)];
    const spec = this.makeSpec(p.rushRound, size);
    const startsAt = Date.now();
    this.prepare(p, spec, startsAt);
    this.host.send(p, 'match:round', { ...this.roundPayload(spec, startsAt), solved: p.rushSolved, pieces: p.rushPieces });
    this.sendProgress(p);
  }

  private checkRoundOver(): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    const alive = this.alive();
    const humansIn = alive.filter((p) => !p.isBot && !p.left);
    // Everyone real has gone: nothing left to decide.
    if (!humansIn.length) return this.closeRound(true);
    if (this.phase !== 'playing') return;
    if (this.kind === 'rush') return;

    const finished = alive.filter((p) => p.finishedAt !== null);
    if (this.kind === 'teams') {
      // The first team with both players done wins; a team whose players all left loses.
      const gone = (t: number) => this.teamOf(t).every((p) => p.left);
      if (this.teamDone(0) || this.teamDone(1) || gone(0) || gone(1)) return this.closeRound(false);
      return;
    }
    if (this.kind === 'royale') {
      const survivors = alive.length - royaleCut(alive.length);
      if (finished.length >= survivors) return this.closeRound(false);
    } else if (humansIn.every((p) => p.finishedAt !== null)) {
      return this.closeRound(false);
    } else {
      // All but one have finished (e.g. 3 of 4): the last place is decided, close the match.
      const racing = alive.filter((p) => !p.left);
      if (racing.length >= 2 && racing.filter((p) => p.finishedAt === null).length <= 1) return this.closeRound(false);
    }
  }

  /** Ends the current round; `timeUp` = deadline or everybody left. */
  private closeRound(_timeUp: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    if (this.kind !== 'royale') return this.end();

    // Players who left are already knocked out (markLeft), so they are not in alive().
    const alive = this.alive();
    const finished = alive.filter((p) => p.finishedAt !== null).sort(compareRace);
    const unfinished = alive.filter((p) => p.finishedAt === null).sort(compareRace);
    const round = this.spec?.round ?? 0;
    // Exactly the round's cut goes out, whether the round closed normally or the clock ran out:
    // finishers by time first, then the rest by progress; the last ones drop.
    const keep = Math.max(1, alive.length - royaleCut(alive.length));
    const out = [...finished, ...unfinished].slice(keep);
    out.forEach((p, i) => (p.knockedOut = [round, i]));
    const survivors = this.alive();
    this.host.broadcast(this, 'round:end', {
      round,
      eliminated: out.map((p) => p.id),
      survivors: survivors.map((p) => p.id),
    });
    const humansLeft = survivors.some((p) => !p.isBot && !p.left);
    if (survivors.length <= 1 || !humansLeft || round + 1 >= this.royaleSizes.length) return this.end();
    this.phase = 'between';
    this.deadline = null;
    this.emitRoom();
    this.later(ROYALE_BREAK_MS, () => this.beginRound(round + 1));
  }

  private end(): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.stop();
    this.host.finished(this, this.standings());
  }

  /** Final order, best first. */
  standings(): Participant[] {
    const list = [...this.participants];
    if (this.kind === 'rush') return list.sort((a, b) => b.rushSolved - a.rushSolved || b.rushPieces - a.rushPieces || a.seq - b.seq);
    if (this.kind === 'royale') {
      return list.sort((a, b) => {
        if (!a.knockedOut !== !b.knockedOut) return a.knockedOut ? 1 : -1;
        if (!a.knockedOut && !b.knockedOut) return compareRace(a, b);
        const [ra, ia] = a.knockedOut!;
        const [rb, ib] = b.knockedOut!;
        return rb - ra || ia - ib || a.seq - b.seq;
      });
    }
    if (this.kind === 'teams') {
      const order = this.teamOrder();
      return order.flatMap((t) => this.teamOf(t).sort(compareRace));
    }
    return list.sort(compareRace);
  }

  /** Team match: the place both players of a team share (1 = winners). */
  teamPlace(p: Participant): number | undefined {
    if (this.kind !== 'teams' || p.team === null) return undefined;
    return this.teamOrder().indexOf(p.team) + 1;
  }

  // ------------------------------------------------------------ sabotage

  private attackTarget(from: Participant): Participant | null {
    const rivals = this.alive().filter((p) => p !== from && p.finishedAt === null && !p.left && (this.kind !== 'teams' || p.team !== from.team));
    if (!rivals.length) return null;
    // Hit whoever is ahead.
    return rivals.sort((a, b) => progressOf(b) - progressOf(a))[0];
  }

  private deliverAttack(from: Participant, target: Participant, kind: AttackKind): void {
    const seed = randomSeed();
    const def = ATTACKS[kind];
    this.host.broadcast(this, 'match:attack', {
      from: from.id,
      to: target.id,
      kind,
      seed,
      pieces: def.pieces ?? 0,
      durationMs: def.durationMs,
    });
    this.sendProgress(from);
  }

  private maybeBotAttack(bot: Participant, steps: number): void {
    bot.energy = Math.min(MAX_ENERGY, bot.energy + steps);
    if (bot.energy < LIVE.economy.attackCost || this.rng.next() > 0.35) return;
    const target = this.attackTarget(bot);
    if (!target || target.isBot) return;
    bot.energy -= LIVE.economy.attackCost;
    const kinds: AttackKind[] = ['scramble', 'freeze', 'fog'];
    this.deliverAttack(bot, target, this.rng.pick(kinds));
  }

  // ------------------------------------------------------------ views

  private sendProgress(p: Participant): void {
    this.host.broadcast(this, 'match:progress', {
      id: p.id,
      progress: progressOf(p),
      energy: this.settings.sabotage ? p.energy : undefined,
      solved: this.kind === 'rush' ? p.rushSolved : undefined,
    });
  }

  view(forUserId?: number) {
    return {
      id: this.id,
      code: this.code,
      kind: this.kind,
      game: this.game,
      ranked: this.ranked,
      phase: this.phase,
      hostId: this.hostId,
      autoStartAt: this.autoStartAt,
      settings: this.settings,
      locked: !!this.password,
      pictureVer: this.customPicture ? this.pictureVer : 0,
      round: this.spec?.round ?? 0,
      rounds: this.kind === 'royale' ? this.royaleSizes.length : 1,
      participants: this.participants.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        isBot: p.isBot,
        asPlayer: !!p.posing,
        botLevel: p.botLevel,
        frame: p.frame,
        table: p.table,
        isMe: forUserId !== undefined && p.userId === forUserId,
        ready: this.isReady(p),
        progress: progressOf(p),
        finishedAt: p.finishedAt,
        knockedOut: p.knockedOut ? p.knockedOut[0] : null,
        left: p.left,
        away: p.disconnectedAt !== null && !p.left,
        energy: this.settings.sabotage ? p.energy : null,
        solved: this.kind === 'rush' ? p.rushSolved : null,
        team: p.team,
      })),
    };
  }

  /** Everything a (re)connecting player needs to rebuild the screen. */
  snapshot(userId: number) {
    const p = this.find(userId);
    const spec = this.kind === 'rush' ? (p?.currentSpec ?? this.spec) : this.spec;
    return {
      room: this.view(userId),
      round: spec ? this.roundPayload(spec, this.kind === 'rush' && p ? p.rushStartsAt : this.roundStartsAt) : null,
      chat: this.chat,
      /** Memory: the pairs already found (with faces), so a reloaded board shows them. */
      found: this.foundPairs(userId),
    };
  }

  emitRoom(): void {
    this.checkAutoStart();
    for (const p of this.humans) this.host.send(p, 'room:update', this.view(p.userId!));
  }

  // ------------------------------------------------------------ helpers

  private alive(): Participant[] {
    return this.participants.filter((p) => !p.knockedOut);
  }

  private blank(id: string, userId: number | null, name: string, avatar: string, color: string, isBot: boolean): Participant {
    return {
      id,
      userId,
      name,
      avatar,
      color,
      isBot,
      sockets: new Set(),
      disconnectedAt: null,
      left: false,
      emotes: new Set(),
      botSkill: 1,
      botLevel: null,
      frame: null,
      table: null,
      finishedAt: null,
      knockedOut: null,
      totalMs: 0,
      energy: 0,
      stats: { moves: 0, previewUsed: false, ghostUsed: false, edgesUsed: false },
      rushSolved: 0,
      rushPieces: 0,
      rushRound: 0,
      rushStartsAt: 0,
      currentSpec: null,
      pendingLinks: [],
      actionLog: [],
      ready: false,
      seq: this.seqCounter++,
      finishStamp: null,
      emoteTokens: EMOTE_BURST,
      emoteAt: 0,
      chatTokens: CHAT_BURST,
      chatAt: 0,
      team: null,
    };
  }

  private later(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.pending = this.pending.filter((x) => x !== t);
      fn();
    }, ms);
    this.pending.push(t);
  }

  private stop(): void {
    clearInterval(this.timer);
    clearTimeout(this.autoStartTimer);
    this.autoStartTimer = undefined;
    this.pending.forEach(clearTimeout);
    this.pending = [];
  }

  private close(): void {
    this.phase = 'ended';
    this.stop();
    this.host.closed(this);
  }

  /** Server shutdown or room removal. */
  dispose(): void {
    this.stop();
  }
}

export function progressOf(p: Participant): number {
  if (p.finishedAt !== null) return 1;
  if (p.bot) return p.bot.progress;
  if (!p.tracker) return 0;
  return p.tracker.total ? p.tracker.steps / p.tracker.total : 0;
}

/**
 * Finishers by time, then by progress; players who left go last. Ties go to whoever
 * got there first (finish timestamp), then to join order, so the result never depends
 * on sort stability.
 */
export function compareRace(a: Participant, b: Participant): number {
  if (a.left !== b.left) return a.left ? 1 : -1;
  if (a.finishedAt !== null && b.finishedAt !== null) {
    return a.finishedAt - b.finishedAt || (a.finishStamp ?? Infinity) - (b.finishStamp ?? Infinity) || a.seq - b.seq;
  }
  if (a.finishedAt !== null) return -1;
  if (b.finishedAt !== null) return 1;
  return progressOf(b) - progressOf(a) || a.seq - b.seq;
}
