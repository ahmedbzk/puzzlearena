import { BotLevelSelectComponent } from '../../shared/bot-level-select.component';
import { FriendsService } from '../../core/services/friends.service';
import { MyClanTagComponent } from '../../shared/clan/my-clan-tag.component';
import { viewH, viewW } from '../../core/viewport';
import { EnergyService } from '../../core/services/energy.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild, computed, inject, signal, effect, untracked } from '@angular/core';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { avatarText } from '../../shared/faces/faces';
import { FaceComponent } from '../../shared/faces/face.component';
import { HudCornerComponent } from '../../shared/hud-corner.component';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, firstValueFrom } from 'rxjs';
import { ApiService, GameId, Variant } from '../../core/api/api.service';
import {
  ArenaClient,
  ArenaEvent,
  ArenaKind,
  AttackEvent,
  AttackKind,
  MatchEnd,
  QueueStatus,
  ResumeResult,
  RoomChatLine,
  RoomParticipant,
  RoomSettings,
  RoomView,
  RoundInfo,
  WatchResult,
} from '../../core/arena/arena-client.service';
import { ART_THEMES, ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { formatTime } from '../../core/format';
import { EmoteChannel } from '../../core/race/emote-channel';
import { AuthService } from '../../core/services/auth.service';
import { CommunityService } from '../../core/services/community.service';
import { SoundService } from '../../core/services/sound.service';
import { tierStyle } from '../../core/tiers';
import { TranslatePipe, localized, translate, translateServer } from '../../core/i18n/i18n.service';
import { createJigsawLayout } from '../../games/jigsaw/core/jigsaw-layout';
import { JigsawAction, JigsawRecorder, actionItem, decodeReplay, encodeReplay } from '../../games/jigsaw/core/replay';
import { Spectator } from './spectator';
import { IdleWatch } from '../../core/race/idle-watch';
import { JIGSAW_FLY_MS, MEMORY_TURN_MS, previewMs } from '../../core/race/intro-time';
import { MatchAlertsComponent } from '../../shared/match-alerts.component';
import { MatchExitComponent } from '../../shared/match-exit.component';
import { BOT_LEVELS, BotLevel, PLAYER_OPTIONS, PlayMode, SEATS_NOTE, botLevel, modeCard, OnlineGame, pieceOptions, costsEnergy } from '../../core/play-modes';
import { PartyBgComponent } from '../../shared/party-bg';
import { NoEmojiPipe } from '../../shared/no-emoji.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';

type LobbyPop = 'mode' | 'pieces' | 'rules' | 'picture' | 'invite' | 'settings' | null;
import { JigsawEngine } from '../../games/jigsaw/render/jigsaw-engine';
import { EmoteBarComponent } from '../../shared/emote-bar.component';
import { NavbarComponent } from '../../shared/navbar.component';
import { NgTemplateOutlet } from '@angular/common';
import { IconsPipe } from '../../shared/icons.pipe';
import { CurtainService } from '../../shared/curtain/curtain.service';
import { MedalComponent } from '../../shared/medal.component';
import { MatchRewardsComponent } from '../../shared/match-rewards.component';
import { RoomChatComponent } from './room-chat.component';
import { OnlineSudokuComponent } from './online-sudoku.component';
import { OnlineMemoryComponent } from './online-memory.component';
import { sudokuLevel } from '../../games/sudoku/sudoku';
import { loadPicture, pictureCanvas, roomPictureData } from '../../core/art/room-picture';
import { RoomSettingsFormComponent } from '../../shared/room-settings-form.component';
import { GameSetupService } from '../../core/services/game-setup.service';
import { GAMES } from '../../core/games';
import { useNavBack } from '../../shared/nav-back.service';

type Screen = 'connecting' | 'password' | 'queue' | 'lobby' | 'loading' | 'intro' | 'countdown' | 'playing' | 'waiting' | 'between' | 'out' | 'result' | 'error';
const MENU_MUSIC_SCREENS = new Set<Screen>(['connecting', 'password', 'queue', 'lobby', 'error']);

/** Labels for the online modes (also used by the setup screen). */
export const KIND_INFO: Record<ArenaKind, { name: string; icon: string }> = {
  quick: { name: 'Hızlı Maç', icon: '⚡' },
  ranked: { name: 'Dereceli', icon: '🏆' },
  duel: { name: 'Düello', icon: '⚔️' },
  royale: { name: 'Eleme', icon: '👑' },
  private: { name: 'Özel Oda', icon: '🔑' },
  teams: { name: 'Takım Maçı', icon: '🤝' },
  daily: { name: 'Günün Bulmacası', icon: '📅' },
  rush: { name: 'Hız Modu', icon: '⏱️' },
};
const KIND_ART: Record<string, string> = { quick: 'energy', ranked: 'trophy', duel: 'swords', royale: 'crown', private: 'key', teams: 'friends', daily: 'calendar', rush: 'hourglass' };
for (const [id, info] of Object.entries(KIND_INFO)) localized(info, { name: `arena.kind.${id}` });

const ATTACK_INFO: Record<AttackKind, { name: string; icon: string; hint: string; art?: string }> = {
  scramble: { name: 'Karıştır', icon: '🌪️', hint: 'Rakibin 4 parçasını dağıtır', art: 'tornado' },
  freeze: { name: 'Dondur', icon: '🧊', hint: 'Rakip 3 sn parça tutamaz', art: 'freeze' },
  fog: { name: 'Sis', icon: '🌫️', hint: 'Rakibin ekranı 5 sn bulanır' },
};
for (const [id, info] of Object.entries(ATTACK_INFO)) localized(info, { name: `arena.attack.${id}.name`, hint: `arena.attack.${id}.hint` });
const ATTACK_COST = 6;
const ACTIONS_KEY = 'pa.arena.actions';
/** Sudoku/memory moves of the current board (a reload rebuilds the board from them). */
const BOARD_KEY = 'pa.arena.board';
/** Server text for a party trying ranked (translated through the server-message table). */
/** Countdown value for the final "go" beat (shown translated). */
const GO = 'GO';

/**
 * Online match screen: matchmaking, private room lobby, the puzzle itself
 * (one or more rounds), and the server-decided result.
 */
/** A player on the "everyone is here" screen before a match. */
interface RevealSeat {
  id: string;
  name: string;
  avatar: string;
  frame: string | null;
  me: boolean;
}
/** How long the players stay in view (counted from when the screen is visible), and the exit. */
const REVEAL_MS = 2400;
const REVEAL_OUT_MS = 750;
/** Each kind's colour on that screen. */
const REVEAL_ACCENT: Partial<Record<ArenaKind, string>> = { duel: '#e0245e', royale: '#7c3aed', teams: '#0ea5e9', private: '#ec4899', quick: '#f59e0b', ranked: '#eab308' };

/** How long a ranked search waits before "Normal maçla devam et" shows. */
const RANKED_SLOW_MS = 30_000;

@Component({
  selector: 'app-arena',
  standalone: true,
  imports: [MatchAlertsComponent, BotLevelSelectComponent, MyClanTagComponent, AvatarComponent, TableBgComponent, FaceComponent, EmoteBarComponent, MatchExitComponent, PartyBgComponent, TranslatePipe, HudCornerComponent, GameIconComponent, NoEmojiPipe, IconsPipe, MedalComponent, MatchRewardsComponent, RoomChatComponent, OnlineSudokuComponent, OnlineMemoryComponent, RoomSettingsFormComponent, NavbarComponent, NgTemplateOutlet],
  templateUrl: './arena.component.html',
  styleUrls: ['../play/play.component.scss', './arena.component.scss', './arena-teams.scss', './arena-room.scss'],
})
export class ArenaComponent implements OnInit, OnDestroy {
  constructor() {
    useNavBack(() => this.leave());
  }

  /** Server-sent messages (Turkish) in the player's language. */
  readonly srvText = translateServer;
  readonly friends = inject(FriendsService);
  readonly energyLeft = computed(() => this.energy.current());
  /** Friends already invited to this room (button shows "Davet edildi"). */
  readonly invited = signal<Set<number>>(new Set());
  async inviteFriend(id: number): Promise<void> {
    const code = this.room()?.code;
    if (!code) return;
    if (await this.friends.invite(id, code)) this.invited.set(new Set([...this.invited(), id]));
  }
  private energy = inject(EnergyService);
  @ViewChild('stage', { static: true }) stageRef!: ElementRef<HTMLDivElement>;
  @ViewChild('specStage', { static: true }) specStageRef!: ElementRef<HTMLDivElement>;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private zone = inject(NgZone);
  private api = inject(ApiService);
  readonly arena = inject(ArenaClient);
  readonly auth = inject(AuthService);
  readonly community = inject(CommunityService);
  /** "u12" → 12 (bots have no account). */
  readonly costsEnergy = costsEnergy;
  /** Shown as a bot (a showcase room's host plays as a regular player). */
  botLike(p: { isBot: boolean; asPlayer?: boolean }): boolean {
    return p.isBot && !p.asPlayer;
  }
  /** Showcase room: seconds until its host starts the match. */
  readonly autoStartLeft = computed(() => {
    const at = this.room()?.autoStartAt;
    return at ? Math.max(0, Math.ceil((at - this.serverClock()) / 1000)) : null;
  });
  userIdOf(participantId: string): number | null {
    return participantId.startsWith('u') ? Number(participantId.slice(1)) || null : null;
  }
  readonly sound = inject(SoundService);
  private curtain = inject(CurtainService);
  private setup = inject(GameSetupService);

  readonly screen = signal<Screen>('connecting');
  /** After the first finisher: when our time runs out (server clock); null before that. */
  readonly graceEndsAt = signal<number | null>(null);
  /** Shown only while we are still racing. */
  readonly graceLeft = computed(() => {
    const end = this.graceEndsAt();
    return end !== null && this.screen() === 'playing' && this.kind() !== 'rush' ? Math.max(0, end - this.serverClock()) : null;
  });
  /** The AFK warning's countdown (null: no warning up). */
  readonly idleLeft = signal<number | null>(null);
  /** Memory: the faces shown for 1 s before the countdown. */
  readonly memoryPeek = signal<number[] | null>(null);
  /** Sudoku/memory idle help: bumped to show a hint on the board, 0 hides it. */
  readonly boardHint = signal(0);
  /** The opening show for the next countdown (pieces fly apart / memory cards shown), if any. */
  private pendingShow: ((ms: number) => Promise<void>) | null = null;
  /** How long the opening show would like (by difficulty); it gets less if the round starts sooner. */
  private showWanted = 2800;
  /**
   * AFK rule: a hint after 10 s without a touch, a warning at 30 s, and after 40 s the player
   * leaves the match (last place). Not in Günün Oyunu (solo, its own clock).
   */
  private idle = new IdleWatch({
    hint: () => (this.game() === 'jigsaw' ? this.engine?.showHint() : this.boardHint.update((n) => n + 1)),
    clear: () => {
      this.engine?.clearHint();
      this.boardHint.set(0);
    },
    out: () => this.leave(),
  });
  /**
   * Music follows the screen: room lobby, queue and errors play the menu music, a match the match loop.
   * The result screen keeps whatever the placement jingle (sound.matchOver) left: it brings the menu music back.
   */
  private readonly screenMusic = effect(() => {
    const screen = this.screen();
    if (screen === 'result') return;
    untracked(() => this.sound.music(MENU_MUSIC_SCREENS.has(screen) ? 'menu' : 'match'));
  });
  readonly error = signal<string | null>(null);
  readonly queue = signal<QueueStatus | null>(null);
  /** Hızlı Oyun in several games: each queue's latest state, by game. */
  readonly multiQueues = signal<{ game: GameId; ranked: boolean; size: number; status: QueueStatus | null }[]>([]);
  readonly room = signal<RoomView | null>(null);
  readonly round = signal<RoundInfo | null>(null);
  readonly countdown = signal('5');
  readonly elapsed = signal(0);
  readonly connectedSteps = signal(0);
  readonly totalSteps = signal(1);
  readonly showPreview = signal(false);
  readonly ghost = signal(false);
  readonly edgesOnly = signal(false);
  /** "Ekranı dondur": the table stays put, only pieces move (kept across rounds). */
  readonly viewLocked = signal(false);
  readonly previewUrl = signal<string | null>(null);
  readonly toast = signal<string | null>(null);
  readonly fog = signal(false);
  readonly frozen = signal(false);
  readonly result = signal<MatchEnd | null>(null);
  readonly roundNote = signal<string | null>(null);
  readonly lostConnection = signal(false);
  /** When the connection dropped: the server keeps our place for RECONNECT_GRACE_MS. */
  private lostAt = 0;
  readonly lostLeft = signal(0);
  private lostTimer?: ReturnType<typeof setInterval>;
  /** Connection bars from the measured round trip: 3 good, 2 fair, 1 poor. */
  readonly connBars = computed(() => {
    const r = this.arena.rtt();
    if (r === null) return 0;
    return r < 150 ? 3 : r < 400 ? 2 : 1;
  });
  readonly copied = signal(false);
  /** Joining a locked room / the host editing the password. */
  readonly passDraft = signal('');
  readonly passError = signal<string | null>(null);
  readonly passBusy = signal(false);
  readonly joinCodeAsked = signal('');
  readonly sharing = signal(false);
  /** Lobby chat of the current room (lines from blocked players are dropped). */
  readonly chatLines = signal<RoomChatLine[]>([]);
  private chatRoomId: string | null = null;
  readonly humanCount = computed(() => this.room()?.participants.filter((p) => !p.isBot && !p.left).length ?? 0);
  readonly seatColors = computed(() => Object.fromEntries((this.room()?.participants ?? []).map((p) => [p.id, p.color])));
  readonly emotes = new EmoteChannel();
  /** Spectating: whose board is open (participant id). */
  readonly watchId = signal<string | null>(null);
  readonly watched = computed(() => this.room()?.participants.find((p) => p.id === this.watchId()) ?? null);
  readonly watchLoading = signal(false);
  /** Someone from the last match opened a rematch lobby. */
  readonly rematchInvite = signal<{ code: string; game: string; from: string } | null>(null);
  /** "Rövanş" on the result screen: modes played with other real players. */
  readonly canRematch = computed(() => {
    const k = this.kind();
    if (k !== 'quick' && k !== 'duel' && k !== 'royale' && k !== 'private' && k !== 'teams') return false;
    return (this.room()?.participants ?? []).some((p) => !p.isBot && !p.isMe && !p.left);
  });
  /** Watching a sudoku/memory rival: their board, rebuilt from the links the server accepted. */
  readonly specBoard = signal<{ seed: number; mode: number; links: [number, number][]; found: [number, number, number][] } | null>(null);
  readonly watchLook = computed(() => ({ frame: this.watched()?.frame ?? null, table: this.watched()?.table ?? null }));
  spectatorStyle(): string {
    return this.spectator?.style.label ?? translate('arena.botBoard');
  }

  // ------------------------------------------------------------ room lobby
  readonly pop = signal<LobbyPop>(null);
  readonly partyCard = computed(() => modeCard(this.room()?.settings.party ?? 'private'));
  readonly queueCard = computed(() => modeCard((this.queue()?.kind ?? this.kind()) as PlayMode));
  readonly roomName = computed(() => {
    const r = this.room();
    if (r?.settings.name?.trim()) return r.settings.name.trim();
    const host = r?.participants.find((p) => p.id === r.hostId);
    return host ? translate('arena.lobbyOf', { name: host.name }) : translate('arena.lobby');
  });
  readonly playerChoices = computed(() => PLAYER_OPTIONS[this.room()?.settings.party ?? 'private']);
  /** The smallest match size that still fits everyone already in the room. */
  readonly minPlayers = computed(() => {
    const n = this.room()?.participants.length ?? 1;
    return this.playerChoices().find((c) => c >= n) ?? n;
  });
  readonly pieceChoices = computed(() => pieceOptions(this.room()?.settings.party ?? 'private', this.onlineGame()));
  readonly onlineGame = computed(() => this.game() as OnlineGame);
  /** Label of the size setting: pieces, difficulty or deck. */
  readonly sizeKey = computed(() => (this.game() === 'sudoku' ? 'hub.difficulty' : this.game() === 'memory' ? 'hub.deck' : 'arena.pieceCount'));
  readonly seatsNote = computed(() => SEATS_NOTE[this.room()?.settings.party ?? 'private']);
  readonly hostButton = computed(() => {
    const r = this.room();
    // Private and team rooms just start (empty seats are filled with bots); open-mode rooms look for rivals first.
    if (!r || r.settings.party === 'private' || r.settings.party === 'teams') return translate('arena.startCaps');
    return translate(this.hasBots() ? 'arena.startCaps' : 'arena.findRivalsCaps');
  });
  /** Drawn icon in front of the host's start button (null: plain "START!"). */
  readonly hostIcon = computed(() => {
    const r = this.room();
    if (!r) return null;
    if (r.settings.party === 'teams') return r.participants.length < 4 ? 'bot' : null;
    if (r.settings.party === 'private') return r.participants.length < 2 ? 'bot' : null;
    return this.hasBots() ? 'bot' : 'flag-world';
  });
  // ---- party lobby
  readonly botLevels = BOT_LEVELS;
  readonly levelOf = botLevel;
  /** Difficulty of the next bot the host adds. */
  readonly newBotLevel = signal<BotLevel>('normal');
  readonly hasBots = computed(() => !!this.room()?.participants.some((p) => p.isBot));
  /** Competitive modes: rivals' boards can be watched only once you are done yourself. */
  readonly canWatchRivals = computed(() => {
    const me = this.me();
    // Sudoku/memory: everyone has the same board, so a rival's board would show the answers.
    // Every mode: no copying from a rival's board mid-race (server: room.ts noPeeking).
    if (!me) return true;
    return me.finishedAt !== null || me.knockedOut !== null || me.left || this.screen() === 'result';
  });
  readonly canAddBot = computed(() => {
    const r = this.room();
    return !!r && this.isHost() && r.settings.party !== 'ranked' && r.participants.length < r.settings.maxPlayers;
  });
  readonly lobbyNote = computed(() => {
    const r = this.room();
    if (!r) return '';
    if (r.settings.party !== 'private' && r.settings.party !== 'teams' && this.hasBots()) return translate('arena.botsInLobby');
    return SEATS_NOTE[r.settings.party];
  });
  /** How long this search has been running (ms). */
  readonly searchMs = signal(0);
  /** Ranked has no bots: after RANKED_SLOW_MS of searching we offer the normal queue. */
  readonly rankedSlow = computed(() => this.queueCard().id === 'ranked' && this.searchMs() >= RANKED_SLOW_MS && this.queue()?.startsInMs == null);
  private searchFrom = 0;
  /** The party lobby we searched from: its own updates (search cancelled) open the lobby again. */
  private partyRoomId: string | null = null;
  /** The match was found from the search screen: the loading card says so. */
  readonly foundFromQueue = signal(false);
  /** Before the first round: every player fitted in the middle, then the board opens behind them. */
  readonly reveal = signal<{ seats: RevealSeat[]; teams: RevealSeat[][] | null; size: number; rows: number; accent: string; art: string | null; out: boolean } | null>(null);
  private revealSince = 0;
  /** The entrance plays once the curtain starts opening, not behind it. */
  readonly revealLive = computed(() => ['opening', 'idle'].includes(this.curtain.state()));
  private readonly revealClock = effect(() => {
    if (this.revealShown() && this.revealLive()) untracked(() => (this.revealSince ||= Date.now()));
  });
  /** Only over the match start: a result, error or lobby never sits under it. */
  readonly revealShown = computed(() => {
    const v = this.reveal();
    return v && ['loading', 'intro', 'countdown'].includes(this.screen()) ? v : null;
  });
  readonly myAvatar = computed(() => this.auth.user()?.avatar ?? '🙂');
  /** Rivals already in the search, drawn around you on the radar. */
  readonly queueOthers = computed(() => (this.queue()?.players ?? []).filter((x) => !x.me));
  /** The games this search waits in (one, or several for a multi-game Hızlı Oyun). */
  readonly searchGames = computed(() => {
    const multi = this.multiQueues();
    const grad = (g: string) => GAMES.find((x) => x.id === g)?.gradient ?? 'linear-gradient(135deg, #7c3aed, #4338ca)';
    if (multi.length) return multi.map((m) => ({ game: m.game, gradient: grad(m.game), waiting: m.status?.waiting ?? 1, max: m.status?.maxPlayers ?? m.size }));
    const g = (this.queue()?.game as GameId | undefined) ?? this.game();
    return [{ game: g, gradient: grad(g), waiting: this.queue()?.waiting ?? 1, max: this.queue()?.maxPlayers ?? 0 }];
  });
  readonly gameGradient = computed(() => GAMES.find((x) => x.id === this.game())?.gradient ?? 'linear-gradient(135deg, #7c3aed, #4338ca)');
  orbitAngle(i: number, n: number): number {
    return -90 + (360 / Math.max(n, 1)) * i + (n % 2 ? 0 : 45);
  }
  /** Matchmaking seats: who is waiting (you first), then free places. */
  readonly queueSeats = computed(() => {
    const q = this.queue();
    const u = this.auth.user();
    const list = q?.players?.length ? [...q.players] : [{ name: u?.username ?? '', avatar: u?.avatar ?? '🙂', me: true }];
    list.sort((x, y) => Number(y.me) - Number(x.me));
    const max = Math.max(q?.maxPlayers ?? 4, list.length);
    return Array.from({ length: max }, (_, i) => list[i] ?? null);
  });
  /** Small previews for the room's picture picker (drawn once). */
  private thumbs?: { id: string; src: string }[];
  pictureThumbs(): { id: string; src: string }[] {
    this.thumbs ??= ART_THEMES.map((t) => ({ id: t.id, src: createArtCanvas(200, 150, t.id, 7).toDataURL('image/jpeg', 0.8) }));
    return this.thumbs;
  }
  pieceName(n: number): string {
    return this.pieceChoices().find((m) => m.pieces === n)?.name ?? '';
  }
  // ---- 2v2 team match lobby
  readonly isTeamRoom = computed(() => this.room()?.settings.party === 'teams');
  /** Friend rooms (private race or 2v2): invites, password, bots on empty seats. */
  readonly isFriendRoom = computed(() => this.room()?.settings.party === 'private' || this.isTeamRoom());
  readonly teamMembers = computed(() => {
    const ps = this.room()?.participants ?? [];
    return [ps.filter((p) => p.team === 0), ps.filter((p) => p.team === 1)];
  });
  readonly myTeam = computed(() => this.me()?.team ?? null);
  /** Room lobby cards: a big character each, smaller when the room seats more than four. */
  readonly cardAvatar = computed(() => ((this.room()?.settings.maxPlayers ?? 2) > 4 ? 64 : 110));
  /** Participant id → avatar, for the chat's faces. */
  readonly seatAvatars = computed(() => Object.fromEntries((this.room()?.participants ?? []).map((p) => [p.id, p.avatar])));
  /** Role line on a lobby card. */
  seatRole(p: RoomParticipant): string {
    const host = this.room()?.hostId === p.id;
    return translate(p.isMe ? 'room.role.you' : host ? 'room.role.host' : this.botLike(p) ? 'room.role.bot' : p.away ? 'room.role.away' : 'room.role.player');
  }
  /** Start button: a team room fills its empty seats with bots. */
  startFill(): boolean {
    const r = this.room();
    if (!r) return false;
    if (r.settings.party === 'teams') return r.participants.length < 4;
    return r.settings.party === 'private' && r.participants.length < 2;
  }
  joinTeam(team: number): void {
    void this.arena.request('room:team', { team }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }
  moveTeam(p: RoomParticipant): void {
    void this.arena.request('room:team', { id: p.id, team: p.team === 0 ? 1 : 0 }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }
  /** Result screen: did my team win (both of us share 1st place)? */
  readonly teamResult = computed(() => {
    const res = this.result();
    if (!res || res.kind !== 'teams' || !res.me) return null;
    return res.me.placement === 1 ? 'won' : 'lost';
  });
  readonly readyCount = computed(() => this.room()?.participants.filter((p) => p.ready).length ?? 0);
  readonly allReady = computed(() => !!this.room() && this.readyCount() === this.room()!.participants.length);
  readonly emptySlots = computed(() => {
    const r = this.room();
    return r ? Array.from({ length: Math.max(0, r.settings.maxPlayers - r.participants.length) }) : [];
  });
  /** Matchmaking: our seat, seats already taken (names stay hidden), free seats. */
  readonly queueSlots = computed<('me' | 'found' | 'free')[]>(() => {
    const q = this.queue();
    const max = q?.maxPlayers ?? 4;
    const waiting = Math.max(1, q?.waiting ?? 1);
    return Array.from({ length: max }, (_, i) => (i === 0 ? 'me' : i < waiting ? 'found' : 'free'));
  });
  /** The room's picture, faint behind the lobby (cached per picture). */
  private artCache = new Map<string, string>();
  readonly lobbyArt = computed(() => {
    const pic = this.room()?.settings.picture ?? 'random';
    if (pic === 'custom') return this.roomPicUrl() ? `url(${this.roomPicUrl()})` : 'none';
    const id = pic === 'random' ? 'nightcity' : pic;
    if (!this.artCache.has(id)) {
      try {
        this.artCache.set(id, `url(${createArtCanvas(480, 360, id as ArtThemeId, 7).toDataURL('image/jpeg', 0.7)})`);
      } catch {
        this.artCache.set(id, 'none');
      }
    }
    return this.artCache.get(id)!;
  });
  private spectator?: Spectator;
  /** Own moves not yet sent to the server (for whoever watches us). */
  private outbox: (string | number)[][] = [];
  private lastFlush = 0;
  /** Every link of the current puzzle, resent after a reconnect (the server ignores repeats). */
  private sentLinks: [number, number][] = [];
  /** Server time when this screen first saw the match running (to find its result after a lost connection). */
  private matchSeenAt: number | null = null;

  readonly kindInfo = KIND_INFO;
  readonly kindArt = computed(() => KIND_ART[this.kind()] ?? 'jigsaw');
  readonly attacks = Object.entries(ATTACK_INFO) as [AttackKind, (typeof ATTACK_INFO)[AttackKind]][];
  readonly attackCost = ATTACK_COST;
  readonly themes = ART_THEMES;
  readonly privateModes = [24, 48, 100, 150, 300, 500];
  readonly format = formatTime;
  readonly tier = tierStyle;
  readonly tableCss = tableCss;
  readonly tableBackground = computed(() => this.auth.user()?.table?.value ?? null);

  readonly kind = signal<ArenaKind>('quick');
  /** Bots are named as bots only in a private room (its host adds them); elsewhere they pass as players. */
  readonly showBots = computed(() => this.kind() === 'private' || this.kind() === 'teams');
  /** Which game this match is: puzzle runs on the canvas engine, sudoku and memory on their own boards. */
  readonly game = signal<GameId>('jigsaw');
  /** Sudoku / memory board: may it be played right now. */
  readonly boardOn = signal(false);
  /** Moves the board starts from (after a reload). */
  readonly boardRestore = signal<[number, number][]>([]);
  /** Memory: pairs found before a reload (from the server, with faces). */
  readonly memoryFound = signal<[number, number, number][]>([]);
  /** Memory: the server reveals each card we turn up (it keeps the deck). */
  readonly revealCard = async (card: number): Promise<number> => {
    const ack = await this.arena.request<{ face: number }>('play:flip', { card });
    if (!ack.ok) {
      this.showToast(this.srvText(ack.error));
      throw new Error(ack.error);
    }
    return ack.face;
  };
  /** The private room's own picture (fetched from the server once per version). */
  private roomPic: { ver: number; img: HTMLImageElement } | null = null;
  private roomPicLoading: Promise<void> | null = null;
  readonly roomPicUrl = signal<string | null>(null);
  readonly myId = computed(() => `u${this.auth.user()?.id ?? 0}`);
  readonly me = computed(() => this.room()?.participants.find((p) => p.id === this.myId()) ?? null);
  readonly isHost = computed(() => !!this.room() && this.room()!.hostId === this.myId());
  readonly sabotage = computed(() => !!this.room()?.settings.sabotage);
  readonly racers = computed(() => {
    const list = [...(this.room()?.participants ?? [])];
    return list.sort((a, b) => order(a) - order(b) || (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity) || b.progress - a.progress);
  });
  readonly myProgress = computed(() => this.connectedSteps() / Math.max(1, this.totalSteps()));
  readonly timeText = computed(() => formatTime(this.elapsed()));
  readonly rushLeft = computed(() => {
    const r = this.round();
    return r?.endsAt ? Math.max(0, r.endsAt - this.serverClock()) : null;
  });
  readonly title = computed(() => {
    const info = KIND_INFO[this.kind()];
    const r = this.round();
    const size = r ? this.sizeText(r.mode, r.pieceCount) : '';
    if (this.kind() === 'royale' && r)
      return translate('arena.titleRoyale', { icon: info.icon, name: info.name, round: r.round + 1, rounds: r.rounds, size });
    if (this.kind() === 'rush' && r) return translate('arena.titleRush', { icon: info.icon, name: info.name, n: r.solved ?? 0 });
    return `${info.icon} ${info.name}${size ? ' · ' + size : ''}`;
  });
  readonly shareText = computed(() => {
    const res = this.result();
    const r = this.round();
    if (!res?.daily || !r) return '';
    return translate('arena.share', {
      day: res.daily.day,
      n: r.pieceCount,
      time: formatTime(res.daily.bestTimeMs),
      rank: res.daily.rank,
      total: res.daily.total,
    });
  });

  private serverClock = signal(Date.now());
  private engine?: JigsawEngine;
  private recorder = new JigsawRecorder();
  private recordedSpec: RoundInfo | null = null;
  private subs = new Subscription();
  private clock?: ReturnType<typeof setInterval>;
  private timeouts: ReturnType<typeof setTimeout>[] = [];
  private destroyed = false;
  private engineToken = 0;
  private stats = { moves: 0, previewUsed: false, ghostUsed: false, edgesUsed: false };
  private lastSave = 0;

  async ngOnInit(): Promise<void> {
    const q = this.route.snapshot.queryParamMap;
    this.kind.set((q.get('kind') as ArenaKind) ?? 'quick');
    this.subs.add(this.arena.events.subscribe((e) => this.onEvent(e)));
    this.clock = setInterval(() => this.onClock(), 100);

    try {
      await this.arena.connect();
    } catch (e) {
      return this.fail(e instanceof Error ? e.message : translate('arena.connectFailed'));
    }
    if (this.destroyed) return;

    // Back into a match we were already in (page reload, lost connection)?
    const resume = await this.arena.request<ResumeResult>('arena:resume');
    if (resume.ok && resume.inRoom && resume.room) {
      this.kind.set(resume.room.kind);
      this.game.set((resume.room.game ?? 'jigsaw') as GameId);
      this.syncRoomPicture(resume.room.pictureVer ?? 0);
      this.room.set(resume.room);
      this.chatRoomId = resume.room.id;
      this.chatLines.set((resume.chat ?? []).filter((l) => !this.community.isBlocked(this.userIdOf(l.pid))));
      this.memoryFound.set(resume.found ?? []);
      if (resume.round && resume.room.phase !== 'lobby') await this.startRound(resume.round, true);
      else this.screen.set('lobby');
      return;
    }
    // "Oyuna katıl" from the lobby, but the match ended meanwhile: nothing to join.
    if (q.get('rejoin')) {
      void this.router.navigate(['/'], { replaceUrl: true });
      return;
    }
    await this.begin(q);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.idle.destroy();
    this.subs.unsubscribe();
    clearInterval(this.clock);
    clearInterval(this.lostTimer);
    this.timeouts.forEach(clearTimeout);
    this.engine?.destroy();
    this.spectator?.destroy();
    this.emotes.dispose();
    // Leaving the screen leaves the queue/room (a running match counts as given up).
    if (this.screen() !== 'result' && this.screen() !== 'error') this.arena.send('arena:leave', {});
  }

  private async begin(q: import('@angular/router').ParamMap): Promise<void> {
    const game = (q.get('game') as GameId) ?? 'jigsaw';
    this.game.set(game);
    const variant = (q.get('variant') as Variant) ?? 'classic';
    const mode = Number(q.get('mode')) || 48;
    // Match size chosen in the setup lobby (queues that allow it, private rooms).
    const players = Number(q.get('players')) || undefined;
    const kind = this.kind();
    let ack;
    if (kind === 'daily' || kind === 'rush') {
      this.screen.set('loading');
      ack = await this.arena.request('solo:start', { game, kind, variant });
    } else if (kind === 'private') {
      const code = q.get('code');
      ack = q.get('rematch') === '1'
        ? await this.arena.request('room:rematch', {})
        : code
        ? await this.arena.request('room:join', { code })
        : await this.arena.request('room:create', {
            game,
            password: this.setup.takeRoomPassword() ?? undefined,
            settings: {
              party: q.get('party') ?? 'private',
              mode,
              variant,
              picture: q.get('picture') === 'custom' ? 'random' : (q.get('picture') ?? 'random'),
              sabotage: q.get('sabotage') === '1',
              maxPlayers: players,
              ...(q.get('name') ? { name: q.get('name')! } : {}),
            },
          });
      if (ack.ok) {
        this.screen.set('lobby');
        // "Arkadaşınla oyna" on a mode screen: the new room opens with the invite card up.
        if (!code && q.get('davet') === '1') this.pop.set('invite');
        const own = this.setup.customImage();
        if (!code && q.get('picture') === 'custom' && own) void this.sendRoomPicture(own);
      } else if (code && ack.code === 'password') {
        // A locked room: ask for its password here instead of failing.
        this.joinCodeAsked.set(code.trim().toUpperCase());
        this.passDraft.set('');
        this.passError.set(null);
        this.screen.set('password');
        return;
      }
    } else if (q.get('multi')) {
      // "jigsaw.quick.48,sudoku.ranked.35": wait in every one, the first match wins.
      const entries = q
        .get('multi')!
        .split(',')
        .map((e) => e.split('.'))
        .filter(([g, k, n]) => !!g && (k === 'quick' || k === 'ranked') && Number(n) > 0)
        .slice(0, 6)
        .map(([g, k, n]) => ({ game: g as GameId, kind: k as 'quick' | 'ranked', mode: Number(n), variant, players }));
      if (entries.length) this.game.set(entries[0].game);
      this.multiQueues.set(entries.map((e) => ({ game: e.game, ranked: e.kind === 'ranked', size: e.mode, status: null })));
      ack = await this.arena.request('queue:joinMany', { entries });
      if (ack.ok) this.screen.set('queue');
    } else {
      ack = await this.arena.request('queue:join', { game, kind, mode, variant, players });
      if (ack.ok) this.screen.set('queue');
    }
    if (!ack.ok) this.fail(ack.error);
  }

  // ------------------------------------------------------------ server events

  private onEvent(e: ArenaEvent): void {
    switch (e.type) {
      case 'queue:update':
        if (this.multiQueues().length && e.data.game) {
          const d = e.data;
          this.multiQueues.update((l) => l.map((m) => (m.game === d.game && m.size === d.mode && (m.ranked === (d.kind === 'ranked')) ? { ...m, status: d } : m)));
          // The big card follows the search closest to starting.
          const best = this.multiQueues()
            .map((m) => m.status)
            .filter((x): x is QueueStatus => !!x)
            .sort((a, b) => (a.startsInMs ?? 1e9) - (b.startsInMs ?? 1e9) || b.waiting - a.waiting)[0];
          this.queue.set(best ?? d);
        } else this.queue.set(e.data);
        // The party lobby went into matchmaking together.
        if (this.screen() !== 'queue') {
          this.pop.set(null);
          this.partyRoomId = this.room()?.id ?? null;
          this.room.set(null);
          this.kind.set(e.data.kind);
          this.screen.set('queue');
        }
        break;
      case 'room:update':
        if (e.data.id !== this.chatRoomId) {
          this.chatRoomId = e.data.id;
          this.chatLines.set([]);
        }
        this.room.set(e.data);
        if (e.data.game) this.game.set(e.data.game as GameId);
        this.syncRoomPicture(e.data.pictureVer ?? 0);
        // A party lobby that started with its own bots plays its mode right in the room.
        if (e.data.phase !== 'lobby' && e.data.kind !== this.kind()) this.kind.set(e.data.kind);
        // A match made by matchmaking starts right away: stay on the search screen meanwhile
        // (friend rooms and party lobbies still open their lobby).
        if (e.data.phase === 'lobby' && this.screen() !== 'error') {
          const fromSearch = this.screen() === 'queue' && e.data.id !== this.partyRoomId;
          if (!fromSearch) this.screen.set('lobby');
        }
        break;
      case 'match:round':
        void this.startRound(e.data, false);
        break;
      case 'match:progress':
        if (e.data.id === this.watchId() && this.spectator?.isBot) this.spectator.setBotProgress(e.data.progress);
        this.patchParticipant(e.data.id, (p) => ({
          ...p,
          progress: e.data.progress,
          energy: e.data.energy ?? p.energy,
          solved: e.data.solved ?? p.solved,
        }));
        break;
      case 'match:finished':
        if (e.data.endsAt) this.graceEndsAt.set(e.data.endsAt);
        if (e.data.id === this.watchId() && this.spectator?.isBot) this.spectator.setBotProgress(1);
        this.patchParticipant(e.data.id, (p) => ({ ...p, finishedAt: e.data.finishedAt, progress: 1 }));
        if (e.data.id === this.myId() && this.kind() !== 'rush') {
          this.sound.win();
          this.screen.set('waiting');
        } else {
          const p = this.room()?.participants.find((x) => x.id === e.data.id);
          if (p) this.showToast(translate('arena.someoneFinished', { avatar: avatarText(p.avatar), name: p.name, time: formatTime(e.data.finishedAt) }));
        }
        break;
      case 'round:end':
        this.onRoundEnd(e.data.round, e.data.eliminated);
        break;
      case 'match:attack':
        this.onAttack(e.data);
        break;
      case 'match:emote':
        // Blocked players' emotes are not shown.
        if (!this.community.isBlocked(this.userIdOf(e.data.id))) {
          this.emotes.show(e.data.id, e.data.emoji);
          // In the room lobby the emote also lands in the chat, as a sticker.
          const who = this.screen() === 'lobby' ? this.room()?.participants.find((p) => p.id === e.data.id) : null;
          if (who) this.chatLines.update((l) => [...l, { id: -Date.now(), pid: who.id, name: who.name, avatar: who.avatar, text: '', at: Date.now(), emote: e.data.emoji }].slice(-30));
        }
        break;
      case 'match:end':
        this.stopWatching();
        this.onMatchEnd(e.data);
        break;
      case 'room:chat':
        if (!this.community.isBlocked(this.userIdOf(e.data.pid))) this.chatLines.update((l) => [...l, e.data].slice(-30));
        break;
      case 'room:chatlog':
        this.chatLines.set(e.data.filter((l) => !this.community.isBlocked(this.userIdOf(l.pid))));
        break;
      case 'room:rematch':
        this.rematchInvite.set(e.data);
        break;
      case 'room:kicked':
        this.fail(translate('arena.kicked'));
        break;
      case 'spec:actions':
        if (e.data.id === this.watchId()) {
          const sb = this.specBoard();
          if (sb) this.specBoard.set({ ...sb, links: [...sb.links, ...linksOf(e.data.items)], found: [...sb.found, ...foundOf(e.data.items)] });
          else this.zone.runOutsideAngular(() => this.spectator?.push(e.data.items));
        }
        break;
      case 'spec:reset':
        if (e.data.id === this.watchId() && this.specBoard()) this.specBoard.set({ seed: e.data.spec.seed, mode: e.data.spec.mode, links: [], found: [] });
        if (e.data.id === this.watchId() && this.spectator) {
          const s = this.spectator;
          void this.zone.runOutsideAngular(() => s.load(this.withPicture(e.data.spec), [], 0));
        }
        break;
      case 'disconnected':
        this.lostConnection.set(true);
        this.lostAt = Date.now();
        this.lostLeft.set(Math.ceil(RECONNECT_GRACE_MS / 1000));
        clearInterval(this.lostTimer);
        this.lostTimer = setInterval(() => this.lostLeft.set(Math.max(0, Math.ceil((this.lostAt + RECONNECT_GRACE_MS - Date.now()) / 1000))), 500);
        break;
      case 'reconnected':
        this.lostConnection.set(false);
        clearInterval(this.lostTimer);
        void this.onReconnected();
        break;
    }
  }

  /**
   * The socket came back: re-bind it to the match on the server and catch up on what
   * happened meanwhile (missed rounds, links the server never got, or the match ending).
   */
  private async onReconnected(): Promise<void> {
    const ack = await this.arena.request<ResumeResult>('arena:resume');
    if (!ack.ok || this.destroyed) return;
    const screen = this.screen();
    if (screen === 'result' || screen === 'error') return;
    if (ack.inRoom && ack.room) {
      const room = ack.room;
      this.room.set(room);
      if (room.kind !== this.kind()) this.kind.set(room.kind);
      if (room.phase === 'lobby') {
        this.screen.set('lobby');
        return;
      }
      const info = ack.round;
      const cur = this.round();
      // A round (royale) or puzzle (rush) started while we were away: build it now.
      if (info && (!cur || cur.seed !== info.seed || cur.round !== info.round || cur.startsAt !== info.startsAt)) {
        this.stopWatching();
        this.memoryFound.set(ack.found ?? []);
        await this.startRound(info, true);
        return;
      }
      if (info) this.arena.syncClock(info.serverNow);
      // Same puzzle: resend our links; the ones the server already has are ignored.
      for (const [a, b] of this.sentLinks) this.arena.send('play:link', { a, b });
      const me = room.participants.find((p) => p.isMe);
      if (me && me.knockedOut !== null && screen !== 'out') {
        this.onRoundEnd(me.knockedOut, [me.id]);
      } else if (room.phase === 'between' && screen !== 'between' && screen !== 'out') {
        this.setInteractive(false);
        this.screen.set('between');
      } else if (me && me.finishedAt !== null && this.kind() !== 'rush' && screen === 'playing') {
        this.screen.set('waiting');
      }
      return;
    }
    if (ack.queued || screen === 'queue' || screen === 'lobby' || screen === 'connecting') return;
    // The match ended while we were offline: its result is in the match history.
    await this.recoverResult();
  }

  /** Shows the end screen from the saved match (we missed the live match:end). */
  private async recoverResult(): Promise<void> {
    const since = (this.matchSeenAt ?? this.arena.serverNow()) - 30 * 60_000;
    try {
      const game = (this.room()?.game ?? 'jigsaw') as GameId;
      const list = await firstValueFrom(this.api.history(5, game));
      const mine = list.find((m) => m.kind === this.kind() && new Date(m.startedAt).getTime() >= since);
      if (!mine) return this.onMatchEnd({ error: 'Maç sonucu kaydedilemedi.', standings: [] });
      const detail = await firstValueFrom(this.api.match(mine.matchId));
      if (this.destroyed || this.screen() === 'result') return;
      const colors = new Map((this.room()?.participants ?? []).map((p) => [p.name, p] as const));
      const me = detail.players.find((p) => p.isMe);
      this.onMatchEnd({
        matchId: detail.id,
        kind: detail.kind as ArenaKind,
        standings: detail.players.map((p, i) => ({
          placement: p.placement,
          id: p.isMe ? this.myId() : (colors.get(p.name)?.id ?? `x${i}`),
          userId: p.userId,
          name: p.name,
          avatar: p.avatar,
          color: colors.get(p.name)?.color ?? '#888',
          isBot: p.isBot,
          asPlayer: colors.get(p.name)?.asPlayer,
          finishedAt: p.finishTimeMs,
          progress: p.progress,
          left: false,
          knockedOut: null,
          solved: null,
        })),
        me: me
          ? {
              placement: me.placement,
              xpGained: me.xpGained,
              coinsGained: me.coinsGained,
              ratingChange: me.ratingChange,
              ratingAfter: (me.ratingBefore ?? 0) + (me.ratingChange ?? 0),
              tierChanged: null,
              levelUp: null,
              personalBest: false,
              practice: me.xpGained === 0 && me.coinsGained === 0,
            }
          : null,
      });
      this.auth.refresh();
    } catch {
      if (!this.destroyed && this.screen() !== 'result') this.onMatchEnd({ error: 'Maç sonucu kaydedilemedi.', standings: [] });
    }
  }

  private patchParticipant(id: string, fn: (p: RoomParticipant) => RoomParticipant): void {
    const room = this.room();
    if (!room) return;
    this.room.set({ ...room, participants: room.participants.map((p) => (p.id === id ? fn(p) : p)) });
  }

  // ------------------------------------------------------------ rounds

  private async startRound(info: RoundInfo, resuming: boolean): Promise<void> {
    this.arena.syncClock(info.serverNow);
    this.round.set(info);
    this.roundNote.set(null);
    // Moves of the previous puzzle must not land on the new one.
    this.outbox = [];
    this.sentLinks = [];
    this.matchSeenAt ??= this.arena.serverNow();
    // Back in the race (royale's next round): rivals' boards close in competitive modes.
    this.stopWatching();
    const token = ++this.engineToken;
    // A new round (or a rejoin): the time left after the first finisher, if already running.
    this.graceEndsAt.set(info.graceEndsAt ?? null);
    const game = ((info as RoundInfo & { game?: string }).game ?? this.room()?.game ?? this.game()) as GameId;
    this.game.set(game);
    // A round can arrive twice while loading (rejoin sync): keep the "match found" look.
    this.foundFromQueue.set(this.screen() === 'queue' || (this.screen() === 'loading' && this.foundFromQueue()));
    const continuingRush = this.kind() === 'rush' && !resuming && (!!this.engine || (game !== 'jigsaw' && this.screen() === 'playing'));
    if (!continuingRush) this.screen.set('loading');
    if (!resuming && !continuingRush && info.round === 0) this.openReveal();
    this.engine?.destroy();
    this.engine = undefined;
    this.stageRef.nativeElement.innerHTML = '';
    this.connectedSteps.set(0);
    this.edgesOnly.set(false);
    this.frozen.set(false);
    this.fog.set(false);
    this.boardOn.set(false);

    if (game !== 'jigsaw') {
      // Sudoku / memory: the board component draws itself from seed + mode.
      this.previewUrl.set(null);
      this.recordedSpec = null;
      this.boardRestore.set(resuming ? this.loadBoardMoves(info) : []);
      if (!resuming) this.clearBoardMoves();
      if (!resuming) this.memoryFound.set([]);
      const faces = info.preview;
      this.pendingShow = game === 'memory' && faces && !resuming ? (ms) => this.peekMemory(faces, ms, token) : null;
      this.showWanted = previewMs('memory', info.mode) + MEMORY_TURN_MS;
      // The cards are already face up when the curtain opens (no closed → open → closed flicker).
      this.memoryPeek.set(this.pendingShow ? faces! : null);
      if (info.startsAt - this.arena.serverNow() > 300) await this.runCountdown(info.startsAt, token);
      else this.go();
      return;
    }

    const layout = createJigsawLayout({ seed: info.seed, pieceCount: info.mode, aspect: 4 / 3, rotate: info.variant === 'rotate' });
    if (info.picture === 'custom') await this.ensureRoomPicture();
    const own = info.picture === 'custom' ? this.roomPic?.img : undefined;
    const canvas = own ? pictureCanvas(own, layout.width, layout.height) : createArtCanvas(layout.width, layout.height, info.picture as ArtThemeId, info.seed);
    this.totalSteps.set(layout.pieceCount - 1);
    this.previewUrl.set(canvas.toDataURL('image/jpeg', 0.8));

    const engine = new JigsawEngine(layout, canvas, {
      onProgress: (connected) => this.zone.run(() => this.connectedSteps.set(connected)),
      onLink: (a, b) => {
        this.sentLinks.push([a, b]);
        this.arena.send('play:link', { a, b });
      },
      onAction: (a) => this.onAction(a),
      onPickUp: () => {
        this.stats.moves++;
        this.sound.pickUp();
      },
      onSnap: (kind) => (kind === 'board' ? this.sound.board() : this.sound.join()),
      onComplete: () => this.zone.run(() => this.onSolved()),
    });
    await this.zone.runOutsideAngular(async () => {
      const wide = viewW() > 900;
      engine.setSafeArea({ top: 100, right: wide ? 270 : 12, bottom: 70, left: 12 });
      await engine.init(this.stageRef.nativeElement);
      // The opening show starts from the solved picture: never show the scattered table first.
      if (!resuming) engine.showAssembled();
    });
    if (this.destroyed || token !== this.engineToken) {
      engine.destroy();
      return;
    }
    this.engine = engine;
    this.recorder.restart();
    engine.setViewLocked(this.viewLocked());
    this.recordedSpec = info;

    // Rebuild our own progress after a reload from the locally saved moves.
    if (resuming) this.restoreActions(info);
    // Picture held by difficulty (shorter if the clock is tight), then the pieces fly to the table.
    const hold = previewMs('jigsaw', layout.pieceCount);
    this.showWanted = hold + JIGSAW_FLY_MS;
    this.pendingShow = resuming ? null : (ms) => engine.playIntro(ms / 1000, Math.max(0.3, Math.min(hold, ms - JIGSAW_FLY_MS) / 1000));

    if (info.startsAt - this.arena.serverNow() > 300) {
      await this.runCountdown(info.startsAt, token);
    } else {
      this.go();
    }
  }

  /**
   * The start time is fixed by the server. Wait until the transition curtain is
   * fully open, then show only whole seconds: a number never flashes for a
   * fraction of a second (the leftover fraction stays on the loading screen).
   */
  private async runCountdown(startsAt: number, token: number): Promise<void> {
    await this.curtain.whenRevealed();
    if (this.destroyed || token !== this.engineToken) return;
    await this.closeReveal(startsAt);
    if (this.destroyed || token !== this.engineToken) return;
    // Opening show in the time before 5-4-3-2-1 (jigsaw: pieces fly apart; memory: every card shown).
    const show = this.pendingShow;
    this.pendingShow = null;
    const room = startsAt - this.arena.serverNow() - 5000;
    if (show && room > 1800) {
      this.screen.set('intro');
      await show(Math.min(this.showWanted, room - 400));
      if (this.destroyed || token !== this.engineToken) return;
    } else if (show) {
      // No time for the show (late join): start from the normal table / closed cards.
      this.memoryPeek.set(null);
      this.engine?.showTable();
    }
    const wait = startsAt - this.arena.serverNow();
    if (wait <= 300) {
      this.go();
      return;
    }
    // At most 5-4-3-2-1; any extra time stays on the loading screen.
    const whole = Math.min(5, Math.floor(wait / 1000));
    const lead = wait - whole * 1000;
    const current = () => !this.destroyed && token === this.engineToken;
    for (let n = whole; n >= 1; n--) {
      this.later(lead + (whole - n) * 1000, () => {
        if (!current()) return;
        this.screen.set('countdown');
        this.countdown.set(String(n));
        this.sound.countdown(false);
      });
    }
    this.later(wait, () => {
      if (!current()) return;
      this.countdown.set(GO);
      this.sound.countdown(true);
      this.go();
    });
  }

  private openReveal(): void {
    const kind = this.kind();
    const list = (this.room()?.participants ?? []).filter((p) => !p.left);
    if (kind === 'daily' || kind === 'rush' || list.length < 2) {
      this.reveal.set(null);
      return;
    }
    const mine = this.myId();
    const seat = (p: RoomParticipant): RevealSeat => ({ id: p.id, name: p.name, avatar: p.avatar, frame: p.frame ?? null, me: p.id === mine });
    // You first (left / top), the rest in seat order.
    const sorted = [...list].sort((a, b) => Number(b.id === mine) - Number(a.id === mine));
    const teamed = list.some((p) => p.team === 0 || p.team === 1);
    const teams = teamed ? [0, 1].map((t) => sorted.filter((p) => p.team === t).map(seat)) : null;
    const n = list.length;
    const rows = teamed || n <= 4 ? 1 : 2;
    // As big as fits: two players get the big VS look, eight sit in two rows of four.
    const base = n === 2 ? 170 : teamed ? 130 : n <= 4 ? 140 : 112;
    const size = Math.round(Math.max(70, Math.min(base, (viewH() * 0.4) / rows, (viewW() * 0.78) / (rows === 2 ? 4 : teamed ? 5 : n) - 30)));
    this.reveal.set({ seats: sorted.map(seat), teams, size, rows, accent: REVEAL_ACCENT[kind] ?? '#7c3aed', art: modeCard(kind as PlayMode)?.art ?? null, out: false });
    this.revealSince = 0;
  }

  /** Keeps the players in view long enough, then plays the exit and removes the screen. */
  private async closeReveal(startsAt: number): Promise<void> {
    if (!this.reveal()) return;
    // Seen for at least REVEAL_MS once visible, but never eating the opening show + 5-4-3-2-1.
    const budget = startsAt - this.arena.serverNow() - 5000 - 2200 - REVEAL_OUT_MS;
    const seen = this.revealSince ? Date.now() - this.revealSince : 0;
    const hold = Math.min(Math.max(REVEAL_MS - seen, 1600), budget);
    if (hold > 0) await new Promise<void>((resolve) => this.later(hold, resolve));
    if (!this.reveal()) return;
    this.reveal.update((v) => v && { ...v, out: true });
    this.sound.swoosh();
    await new Promise<void>((resolve) => this.later(REVEAL_OUT_MS, resolve));
    this.reveal.set(null);
  }

  private async peekMemory(faces: number[], ms: number, token: number): Promise<void> {
    // Shown since the board appeared; 1 s from the moment the curtain is open.
    this.memoryPeek.set(faces);
    await new Promise<void>((resolve) => this.later(Math.max(300, ms - MEMORY_TURN_MS), resolve));
    if (token !== this.engineToken) return;
    this.memoryPeek.set(null);
    this.sound.swoosh();
    await new Promise<void>((resolve) => this.later(500, resolve));
  }

  private go(): void {
    // Round already running (joined late): no opening show, start from the table / closed cards.
    this.reveal.set(null);
    this.memoryPeek.set(null);
    if (this.pendingShow) {
      this.pendingShow = null;
      this.engine?.showTable();
    }
    if (this.game() !== 'jigsaw') {
      this.screen.set('playing');
      this.boardOn.set(true);
      return;
    }
    if (!this.engine) return;
    this.screen.set('playing');
    this.engine.setInteractive(true);
    if (this.showPreview()) this.stats.previewUsed = true;
    if (this.ghost()) this.stats.ghostUsed = true;
  }

  private setInteractive(on: boolean): void {
    this.engine?.setInteractive(on);
    this.boardOn.set(on);
  }

  /** Round size for titles: pieces, a sudoku level, or cards. */
  sizeText(mode: number, pieceCount: number): string {
    const g = this.game();
    if (g === 'sudoku') return sudokuLevel(mode).name;
    if (g === 'memory') return translate('size.cards', { n: mode });
    return translate('arena.pieces', { n: pieceCount });
  }

  // ---- sudoku / memory boards
  onBoardLink([a, b]: [number, number]): void {
    this.sentLinks.push([a, b]);
    this.arena.send('play:link', { a, b });
    this.stats.moves++;
    const r = this.round();
    if (!r) return;
    try {
      sessionStorage.setItem(BOARD_KEY, JSON.stringify({ key: `${r.seed}:${r.round}:${r.startsAt}`, moves: this.sentLinks }));
    } catch {
      /* storage unavailable */
    }
  }

  onBoardProgress(n: number): void {
    this.connectedSteps.set(n);
  }

  onBoardTotal(n: number): void {
    this.totalSteps.set(n);
  }

  onBoardSolved(): void {
    this.boardOn.set(this.kind() === 'rush');
    this.onSolved();
  }

  onBoardMistake(d: number): void {
    this.showToast(translate('play.sudokuWrong', { d }));
  }

  private loadBoardMoves(info: RoundInfo): [number, number][] {
    try {
      const raw = sessionStorage.getItem(BOARD_KEY);
      if (!raw) return [];
      const saved = JSON.parse(raw) as { key: string; moves: [number, number][] };
      if (saved.key !== `${info.seed}:${info.round}:${info.startsAt}`) return [];
      this.sentLinks = [...saved.moves];
      return saved.moves;
    } catch {
      return [];
    }
  }

  private clearBoardMoves(): void {
    try {
      sessionStorage.removeItem(BOARD_KEY);
    } catch {
      /* ignore */
    }
  }

  private onSolved(): void {
    this.arena.send('play:stats', this.stats);
    this.saveActions(true);
    if (this.kind() === 'rush') {
      this.sound.board();
      this.showToast(translate('arena.rushSolved'));
    }
  }

  private onRoundEnd(round: number, eliminated: string[]): void {
    const room = this.room();
    if (!room) return;
    const names = eliminated.map((id) => room.participants.find((p) => p.id === id)).filter((p): p is RoomParticipant => !!p);
    this.room.set({
      ...room,
      participants: room.participants.map((p) => (eliminated.includes(p.id) ? { ...p, knockedOut: round } : p)),
    });
    const iAmOut = eliminated.includes(this.myId());
    this.setInteractive(false);
    this.roundNote.set(
      iAmOut
        ? translate('arena.youAreOut', { round: round + 1 })
        : translate('arena.roundOver', { round: round + 1, names: names.map((p) => `${avatarText(p.avatar)} ${p.name}`.trim()).join(', ') || '—' }),
    );
    this.screen.set(iAmOut ? 'out' : 'between');
    if (iAmOut) this.sound.lose();
  }

  private onMatchEnd(res: MatchEnd): void {
    this.result.set(res);
    this.setInteractive(false);
    this.screen.set('result');
    if (res.user) this.auth.setUser(res.user);
    const me = res.me;
    this.later(300, () => this.sound.matchOver(me?.placement ?? null));
    this.clearActions();
    this.clearBoardMoves();
    this.uploadReplay(res);
  }

  /** The replay of the (single) puzzle this match was, so others can watch it from match details. */
  private uploadReplay(res: MatchEnd): void {
    const spec = this.recordedSpec;
    if (!res.matchId || !spec || this.kind() === 'rush' || this.kind() === 'royale') return;
    if (!this.recorder.actions.length) return;
    const replay = this.recorder.build({ seed: spec.seed, pieces: spec.mode, picture: spec.picture, variant: spec.variant });
    this.api.saveReplay(res.matchId, replay.durationMs, encodeReplay(replay)).subscribe({ error: () => undefined });
  }

  // ------------------------------------------------------------ attacks

  private onAttack(a: AttackEvent): void {
    const room = this.room();
    const from = room?.participants.find((p) => p.id === a.from);
    const to = room?.participants.find((p) => p.id === a.to);
    const info = ATTACK_INFO[a.kind];
    if (a.to !== this.myId()) {
      this.showToast(`${info.icon} ${from?.name ?? '?'} → ${to?.name ?? '?'}: ${info.name}!`);
      return;
    }
    this.showToast(translate(`arena.attack.${a.kind}.hitYou`, { icon: info.icon, from: from?.name ?? translate('arena.rival') }));
    this.sound.lose();
    const engine = this.engine;
    if (!engine) return;
    if (a.kind === 'scramble') {
      this.zone.runOutsideAngular(() => engine.scramble(a.pieces, a.seed));
    } else if (a.kind === 'freeze') {
      this.frozen.set(true);
      this.zone.runOutsideAngular(() => engine.setFrozen(true));
      this.later(a.durationMs, () => {
        this.frozen.set(false);
        this.engine?.setFrozen(false);
      });
    } else {
      this.fog.set(true);
      this.later(a.durationMs, () => this.fog.set(false));
    }
  }

  sendAttack(kind: AttackKind): void {
    void this.arena.request('play:attack', { kind }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
      else this.sound.join();
    });
  }

  // ------------------------------------------------------------ lobby (private rooms)

  updateSettings(patch: Partial<RoomSettings>): void {
    void this.arena.request('room:update', { settings: patch }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  startRoom(fillBots: boolean): void {
    void this.arena.request('room:start', { fillBots }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  toggle(p: Exclude<LobbyPop, null>): void {
    this.pop.set(this.pop() === p ? null : p);
  }

  /** −/+ through the match sizes the mode allows (never below who is already in). */
  stepPlayers(dir: 1 | -1): void {
    const r = this.room();
    if (!r) return;
    const list = this.playerChoices();
    const i = list.indexOf(r.settings.maxPlayers);
    const next = list[Math.min(list.length - 1, Math.max(0, i + dir))];
    if (next === undefined || next === r.settings.maxPlayers || next < r.participants.length) return;
    this.updateSettings({ maxPlayers: next });
  }

  copyInvite(): void {
    const code = this.room()?.code;
    if (!code) return;
    const text = translate('arena.inviteText', { code });
    void navigator.clipboard?.writeText(text).then(() => this.flashCopied());
  }

  toggleReady(): void {
    void this.arena.request('room:ready', { ready: !this.me()?.ready }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  addBot(): void {
    void this.arena.request('room:bot', { level: this.newBotLevel() }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  /** Host: pick a lobby bot's difficulty. */
  setBotLevelTo(p: RoomParticipant, level: BotLevel): void {
    if (!this.isHost() || !p.isBot) return;
    void this.arena.request('room:botLevel', { id: p.id, level }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  /** Host: click a bot's difficulty to step through the levels. */
  cycleBotLevel(p: RoomParticipant): void {
    if (!this.isHost() || !p.isBot) return;
    const i = BOT_LEVELS.findIndex((l) => l.id === (p.botLevel ?? 'normal'));
    const level = BOT_LEVELS[(i + 1) % BOT_LEVELS.length].id;
    void this.arena.request('room:botLevel', { id: p.id, level }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  setPlayers(n: number): void {
    const r = this.room();
    if (!r || !this.isHost() || n === r.settings.maxPlayers) return;
    if (n < r.participants.length) return this.showToast(translate('arena.tooManyPlayers'));
    this.updateSettings({ maxPlayers: n });
  }

  kick(p: RoomParticipant): void {
    void this.arena.request('room:kick', { id: p.id }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  async submitPassword(): Promise<void> {
    const password = this.passDraft().trim();
    if (!password || this.passBusy()) return;
    this.passBusy.set(true);
    const ack = await this.arena.request('room:join', { code: this.joinCodeAsked(), password });
    this.passBusy.set(false);
    if (ack.ok) {
      this.passDraft.set('');
      this.screen.set('lobby');
    } else if (ack.code === 'password') this.passError.set(ack.error);
    else this.fail(ack.error);
  }

  openSettings(): void {
    this.passDraft.set('');
    this.toggle('settings');
  }

  savePassword(): void {
    const password = this.passDraft().trim();
    if (!password) return;
    void this.arena.request('room:password', { password }).then((ack) => {
      if (!ack.ok) return this.showToast(ack.error);
      this.passDraft.set('');
      this.showToast(translate('arena.passwordSaved'));
    });
  }

  clearPassword(): void {
    void this.arena.request('room:password', { password: '' }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  /** Post the room to the global chat as a card with a join button. */
  shareRoom(): void {
    if (this.sharing()) return;
    this.sharing.set(true);
    void this.arena.request('room:share', {}).then((ack) => {
      this.sharing.set(false);
      this.showToast(ack.ok ? translate('arena.shared') : ack.error);
    });
  }

  pictureSrc(id: string): string {
    if (id === 'custom') return this.roomPicUrl() ?? '';
    return this.pictureThumbs().find((t) => t.id === id)?.src ?? '';
  }

  /** Spectating a room with its own picture: draw that instead of the stock art. */
  private withPicture<T extends { picture: string }>(spec: T): T & { draw?: (w: number, h: number) => HTMLCanvasElement } {
    const img = this.roomPic?.img;
    return spec.picture === 'custom' && img ? { ...spec, draw: (w: number, h: number) => pictureCanvas(img, w, h) } : spec;
  }

  /** Host: an own picture for this private room. */
  async uploadRoomPicture(file: File): Promise<void> {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      await this.sendRoomPicture(img);
    } catch {
      this.showToast(translate('hub.fileError'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private async sendRoomPicture(img: HTMLImageElement): Promise<void> {
    const ack = await this.arena.request('room:picture', { data: roomPictureData(img) });
    if (!ack.ok) this.showToast(ack.error);
  }

  /** A new picture version in the room: fetch it (players see it in the lobby and the puzzle). */
  private syncRoomPicture(ver: number): void {
    if (!ver) {
      this.roomPic = null;
      this.roomPicUrl.set(null);
      return;
    }
    if (this.roomPic?.ver === ver) return;
    void this.ensureRoomPicture();
  }

  private ensureRoomPicture(): Promise<void> {
    this.roomPicLoading ??= (async () => {
      try {
        const ack = await this.arena.request<{ data: string | null; ver: number }>('room:pictureGet');
        if (ack.ok && ack.data) {
          const img = await loadPicture(ack.data);
          this.roomPic = { ver: ack.ver, img };
          this.roomPicUrl.set(ack.data);
        }
      } catch {
        /* the stock art is drawn instead */
      } finally {
        this.roomPicLoading = null;
      }
    })();
    return this.roomPicLoading;
  }

  sendChat(text: string): void {
    void this.arena.request('room:say', { text }).then((ack) => {
      if (!ack.ok) this.showToast(ack.error);
    });
  }

  copyCode(): void {
    const code = this.room()?.code;
    if (!code) return;
    void navigator.clipboard?.writeText(code).then(() => this.flashCopied());
  }

  copyShare(): void {
    void navigator.clipboard?.writeText(this.shareText()).then(() => this.flashCopied());
  }

  private flashCopied(): void {
    this.copied.set(true);
    this.later(1500, () => this.copied.set(false));
  }

  // ------------------------------------------------------------ toolbar

  togglePreview(): void {
    if (this.fog()) return;
    this.showPreview.update((v) => !v);
    if (this.showPreview() && this.screen() === 'playing') this.stats.previewUsed = true;
  }

  toggleGhost(): void {
    if (this.fog()) return;
    this.ghost.update((v) => !v);
    if (this.ghost() && this.screen() === 'playing') this.stats.ghostUsed = true;
    this.engine?.setGhostVisible(this.ghost());
  }

  gatherEdges(): void {
    if (this.screen() !== 'playing') return;
    this.stats.edgesUsed = true;
    this.engine?.gatherEdges();
  }

  toggleEdgesOnly(): void {
    this.edgesOnly.update((v) => !v);
    this.engine?.setEdgesOnly(this.edgesOnly());
  }

  toggleViewLock(): void {
    this.viewLocked.update((v) => !v);
    this.engine?.setViewLocked(this.viewLocked());
  }

  rotate(): void {
    this.engine?.rotateAtPointer();
  }

  zoom(f: number): void {
    this.engine?.zoomBy(f);
  }

  fit(): void {
    this.engine?.fitView();
  }

  sendEmote(emoji: string): void {
    this.arena.send('play:emote', { emoji });
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    if (e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    switch (e.key.toLowerCase()) {
      case 'p':
        this.togglePreview();
        break;
      case 'g':
        this.toggleGhost();
        break;
      case 'e':
        this.gatherEdges();
        break;
      case 'k':
        this.toggleEdgesOnly();
        break;
      case 'r':
        this.rotate();
        break;
      case 'f':
        this.fit();
        break;
      case 'l':
        this.toggleViewLock();
        break;
      case '1':
      case '2':
      case '3':
        if (this.sabotage()) this.sendAttack(this.attacks[Number(e.key) - 1][0]);
        break;
      case 'escape':
        this.showPreview.set(false);
        this.pop.set(null);
        this.stopWatching();
        break;
    }
  }

  // ------------------------------------------------------------ navigation

  leave(): void {
    this.arena.send('arena:leave', {});
    this.router.navigate(['/oyun', this.game()]);
  }

  /** Leaves the ranked search and searches the same games and sizes in the normal queue. */
  toNormal(): void {
    this.arena.send('arena:leave', {});
    const params: Record<string, string | number> = { ...this.route.snapshot.queryParams, kind: 'quick', t: Date.now() };
    if (typeof params['multi'] === 'string') params['multi'] = params['multi'].replace(/\.ranked\./g, '.quick.');
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/arena'], { queryParams: params, replaceUrl: true }));
  }

  again(): void {
    const params = { ...this.route.snapshot.queryParams };
    delete params['code'];
    if (this.room()?.code) {
      // A new lobby with the same settings.
      params['kind'] = 'private';
      params['game'] = this.game();
      const s = this.room()?.settings;
      Object.assign(params, s ? { party: s.party, mode: s.mode, variant: s.variant, picture: s.picture, sabotage: s.sabotage ? 1 : 0 } : {});
    }
    params['t'] = Date.now();
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/arena'], { queryParams: params }));
  }

  /** Same people, same settings: opens (or joins) the rematch lobby. */
  rematch(): void {
    const inv = this.rematchInvite();
    const params: Record<string, string | number> = { kind: 'private', game: this.game(), t: Date.now() };
    if (inv) params['code'] = inv.code;
    else params['rematch'] = 1;
    this.router
      .navigateByUrl('/', { skipLocationChange: true })
      .then(() => this.router.navigate(['/arena'], { queryParams: params }));
  }

  openMatch(id: number): void {
    this.router.navigate(['/mac', id]);
  }

  // ------------------------------------------------------------ helpers

  private onAction(a: JigsawAction): void {
    this.recorder.record(a);
    const r = this.round();
    this.outbox.push(actionItem(r ? this.arena.serverNow() - r.startsAt : 0, a));
    if (Date.now() - this.lastSave > 3000) this.saveActions(false);
  }

  /** Keeps this round's moves in the tab, so a reload can rebuild the board. */
  private saveActions(force: boolean): void {
    const spec = this.recordedSpec;
    if (!spec || (!force && Date.now() - this.lastSave < 3000)) return;
    this.lastSave = Date.now();
    try {
      const replay = this.recorder.build({ seed: spec.seed, pieces: spec.mode, picture: spec.picture, variant: spec.variant });
      sessionStorage.setItem(ACTIONS_KEY, JSON.stringify({ key: `${spec.seed}:${spec.round}`, data: encodeReplay(replay) }));
    } catch {
      /* storage full or unavailable */
    }
  }

  private restoreActions(info: RoundInfo): void {
    try {
      const raw = sessionStorage.getItem(ACTIONS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { key: string; data: string };
      if (saved.key !== `${info.seed}:${info.round}`) return;
      const replay = decodeReplay(saved.data);
      if (!replay) return;
      for (const [, action] of replay.actions) {
        this.engine?.applyAction(action, false);
        this.recorder.record(action);
      }
    } catch {
      /* ignore broken saves */
    }
  }

  private clearActions(): void {
    try {
      sessionStorage.removeItem(ACTIONS_KEY);
    } catch {
      /* ignore */
    }
  }

  private onClock(): void {
    this.flushOutbox();
    this.idle.check(this.screen() === 'playing' && this.kind() !== 'daily');
    this.idleLeft.set(this.idle.outIn());
    const now = this.arena.serverNow();
    this.serverClock.set(now);
    if (this.screen() === 'queue') {
      this.searchFrom ||= now;
      this.searchMs.set(now - this.searchFrom);
    } else if (this.searchFrom) {
      this.searchFrom = 0;
      this.searchMs.set(0);
    }
    const r = this.round();
    if (r && (this.screen() === 'playing' || this.screen() === 'waiting')) {
      const me = this.me();
      if (this.screen() === 'playing' || me?.finishedAt === null) this.elapsed.set(Math.max(0, now - r.startsAt));
      else if (me?.finishedAt !== null && me?.finishedAt !== undefined) this.elapsed.set(me.finishedAt);
    }
  }

  /** Our moves go to the server in small batches, so others can watch our board. */
  private flushOutbox(): void {
    if (!this.outbox.length || Date.now() - this.lastFlush < 250) return;
    this.lastFlush = Date.now();
    this.arena.send('play:actions', { items: this.outbox.splice(0, 200) });
  }

  // ------------------------------------------------------------ spectating

  /** Click on a player in the standings: open (or close) their board. */
  async watch(p: RoomParticipant): Promise<void> {
    if (p.isMe) return this.stopWatching();
    if (p.left) return;
    if (this.watchId() === p.id) return this.stopWatching();
    // Sudoku/memory bots have no moves to show (only their progress).
    if (this.game() !== 'jigsaw' && p.isBot) return;
    if (!this.canWatchRivals()) return this.showToast(this.srvText('Rakipleri ancak kendi bulmacanı bitirince izleyebilirsin.'));
    this.stopWatching();
    this.watchId.set(p.id);
    this.watchLoading.set(true);
    const ack = await this.arena.request<WatchResult>('spec:watch', { id: p.id });
    if (this.watchId() !== p.id || this.destroyed) return;
    if (!ack.ok) {
      this.watchId.set(null);
      this.watchLoading.set(false);
      this.showToast(ack.error);
      return;
    }
    if (this.game() !== 'jigsaw') {
      this.specBoard.set({ seed: ack.spec.seed, mode: ack.spec.mode, links: linksOf(ack.items), found: foundOf(ack.items) });
      this.watchLoading.set(false);
      return;
    }
    const spectator = new Spectator(this.specStageRef.nativeElement, ack.isBot, { top: 110, right: window.innerWidth > 900 ? 270 : 12, bottom: 80, left: 12 });
    this.spectator = spectator;
    await this.zone.runOutsideAngular(() => spectator.load(this.withPicture(ack.spec), ack.items, p.finishedAt !== null ? 1 : p.progress, p.id + p.name));
    if (this.spectator === spectator) this.watchLoading.set(false);
  }

  stopWatching(): void {
    if (!this.watchId()) return;
    this.arena.send('spec:stop', {});
    this.specBoard.set(null);
    this.spectator?.destroy();
    this.spectator = undefined;
    this.watchId.set(null);
    this.watchLoading.set(false);
  }

  private showToast(text: string): void {
    this.toast.set(text);
    this.later(2600, () => {
      if (this.toast() === text) this.toast.set(null);
    });
  }

  private fail(message: string): void {
    this.error.set(message);
    this.screen.set('error');
  }

  private later(ms: number, fn: () => void): void {
    this.timeouts.push(setTimeout(fn, ms));
  }

  readonly goBeat = GO;
  readonly pictureName = (id: string): string => ART_THEMES.find((t) => t.id === id)?.name ?? translate('arena.random');
}

/** Live list: still in the race first, then knocked out, then gone. */
function order(p: RoomParticipant): number {
  if (p.left) return 3;
  if (p.knockedOut !== null) return 2;
  return 0;
}

/** Memory spectating: [t, 'l', a, b, face] items → found pairs with their faces. */
function foundOf(items: unknown): [number, number, number][] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((x): x is [number, string, number, number, number] => Array.isArray(x) && x[1] === 'l' && x.length === 5 && x.slice(2).every((v) => typeof v === 'number'))
    .map((x) => [x[2], x[3], x[4]] as [number, number, number]);
}

/** Sudoku/memory spectating: [t, 'l', a, b] items → links. */
function linksOf(items: unknown): [number, number][] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((x): x is [number, string, number, number] => Array.isArray(x) && x[1] === 'l' && typeof x[2] === 'number' && typeof x[3] === 'number')
    .map((x) => [x[2], x[3]] as [number, number]);
}

/** Same as the server's RECONNECT_GRACE_MS: how long a dropped player keeps their place. */
const RECONNECT_GRACE_MS = 30_000;
