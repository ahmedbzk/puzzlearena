import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { translate, translateServer } from '../i18n/i18n.service';
import type { BotLevel } from '../play-modes';

/** Local NestJS server (see /server). Will come from build config for the Steam build. */
/**
 * Local development: Angular dev server on :4300, API on :3000.
 * On the server everything is served from one address (the web server forwards
 * /api and /socket.io to the API), so the API lives at this page's own origin.
 */
export const API_URL =
  location.port === '4300' ? `${location.protocol}//${location.hostname}:3000/api` : `${location.origin}/api`;
const TOKEN_KEY = 'pa.token';

export interface EquippedItem {
  id: string;
  value: string;
}

export type GameId = 'jigsaw' | 'sudoku' | 'memory';

/** How a match was played. */
export type MatchKind = 'bots' | 'quick' | 'ranked' | 'duel' | 'royale' | 'private' | 'teams' | 'daily' | 'rush';
export type Variant = 'classic' | 'rotate';

/** The player's standing in one game: every game has its own league. */
export interface GameRating {
  id: GameId;
  name: string;
  available: boolean;
  rankedModes: number[];
  rating: number;
  peakRating: number;
  tier: string;
  tierMin: number;
  nextTierMin: number | null;
  unrankedPlayed: number;
  rankedPlayed: number;
  wins: number;
  unrankedRequired: number;
  rankedUnlocked: boolean;
  /** Position on this game's ladder, null until ranked is unlocked. */
  rank: number | null;
}

export interface UserProfile {
  id: number;
  username: string;
  avatar: string;
  frame: EquippedItem | null;
  table: EquippedItem | null;
  coins: number;
  /** Premium currency. */
  gems: number;
  /** Energy (oyun hakkı): rewarded matches cost 1. */
  energy: EnergyView;
  xp: number;
  level: number;
  levelStartXp: number;
  nextLevelXp: number;
  games: Record<GameId, GameRating>;
  steamLinked: boolean;
  email?: string | null;
  /** The e-mail code was typed (never required, only reminded). */
  emailVerified?: boolean;
  /** False for Google/Facebook-only accounts. */
  hasPassword?: boolean;
  /** False until a new player picked an avatar on the welcome screen. */
  onboarded?: boolean;
  /** player | admin (admin sees the management panel). */
  role?: string;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

/** Client ids for social sign-in (null = that button stays hidden). */
export interface AuthProviders {
  google: string | null;
  facebook: string | null;
}

/** The interface language, for e-mails the server sends. */
const langHeader = () => ({ headers: { 'X-Lang': document.documentElement.lang || 'tr' } });

export interface SubmitMatchRequest {
  gameType: GameId;
  /** From startMatch(): energy was spent at the start. Without it the match is practice. */
  ticketId?: string;
  ranked: boolean;
  mode: number;
  pieceCount: number;
  seed: number;
  picture: string;
  startedAt: string;
  variant?: Variant;
  stats: { moves: number; previewUsed: boolean; ghostUsed: boolean; edgesUsed: boolean; mistakes?: number };
  /** The player's time; the server replays the bots itself and decides the standings. */
  timeMs: number;
  /** Sudoku: the solved grid · jigsaw: ms of every join (proof of the solve). */
  grid?: number[];
  joins?: number[];
}

/** A started bot match: the server picks the board and keeps the bots' levels. */
export interface StartMatchResponse {
  ticketId: string;
  rewarded: boolean;
  seed: number;
  bots: BotLevel[];
  user: UserProfile;
}

export interface EnergyOffer {
  id: 'coins' | 'gems';
  energy: number;
  coins: number;
  gems: number;
}

export interface EnergyView {
  current: number;
  max: number;
  /** When the next +1 arrives (ms), null when full. */
  nextAt: number | null;
  /** When it is full again by waiting, null when full (older servers: missing). */
  fullAt?: number | null;
  /** Next daily top-up (Turkey midnight, ms). */
  resetAt: number;
  offers: EnergyOffer[];
}

export interface FriendView {
  requestId: number;
  id: number;
  username: string;
  avatar: string;
  frame: string | null;
  level: number;
  online: boolean;
  lastSeenAt: number | null;
}

export interface LobbyInvite {
  fromId: number;
  fromName: string;
  fromAvatar: string;
  code: string;
  at: number;
}

export interface FriendsList {
  friends: FriendView[];
  incoming: FriendView[];
  outgoing: FriendView[];
  invites: LobbyInvite[];
}

export interface SubmitMatchResponse {
  matchId: number;
  gameType: GameId;
  ratingAfter: number;
  placement: number;
  xpGained: number;
  coinsGained: number;
  ratingChange: number | null;
  tierChanged: { from: string; to: string } | null;
  levelUp: number | null;
  personalBest: boolean;
  /** No energy left: counted, but no XP or gold. */
  practice: boolean;
  /** The order the server decided (bots replayed from the ticket). */
  standings?: { name: string; avatar: string; isPlayer: boolean; finishedAt: number | null; progress: number }[];
  user: UserProfile;
}

export interface MatchSummary {
  matchId: number;
  gameType: string;
  ranked: boolean;
  kind: MatchKind;
  variant: Variant;
  mode: number;
  pieceCount: number;
  picture: string;
  playerCount: number;
  placement: number;
  finishTimeMs: number | null;
  progress: number;
  xpGained: number;
  coinsGained: number;
  ratingChange: number | null;
  winnerName: string | null;
  startedAt: string;
}

export interface MatchPlayerDetail {
  placement: number;
  userId: number | null;
  hasReplay: boolean;
  name: string;
  avatar: string;
  isBot: boolean;
  isMe: boolean;
  /** Team match: 0 (A) or 1 (B). */
  team?: number | null;
  finishTimeMs: number | null;
  progress: number;
  xpGained: number;
  coinsGained: number;
  ratingBefore: number | null;
  ratingChange: number | null;
  moves: number | null;
  previewUsed: boolean | null;
  ghostUsed: boolean | null;
  edgesUsed: boolean | null;
}

export interface MatchDetail {
  id: number;
  gameType: string;
  ranked: boolean;
  kind: MatchKind;
  variant: Variant;
  mode: number;
  pieceCount: number;
  seed: number;
  picture: string;
  playerCount: number;
  winnerName: string | null;
  durationMs: number | null;
  startedAt: string;
  endedAt: string;
  players: MatchPlayerDetail[];
}

export interface PlayerStats {
  played: number;
  wins: number;
  podiums: number;
  rankedPlayed: number;
  rankedWins: number;
  totalPlayMs: number;
  bestByMode: Record<string, number>;
}

export interface LeaderboardRow {
  position: number;
  userId: number;
  username: string;
  avatar: string;
  bestMs: number;
  races: number;
}

export interface RatingRow {
  position: number;
  userId: number;
  username: string;
  avatar: string;
  rating: number;
  rankedPlayed: number;
  tier: string;
}

export interface ReplayResponse {
  matchId: number;
  gameType: GameId;
  kind: MatchKind;
  variant: Variant;
  mode: number;
  seed: number;
  picture: string;
  player: { name: string; avatar: string; placement: number; finishTimeMs: number | null } | null;
  durationMs: number;
  data: string;
}

export interface DailyBoard {
  day: string;
  game: GameId;
  seed: number;
  mode: number;
  picture: string;
  pieceCount: number;
  total: number;
  me: { timeMs: number; rank: number; matchId: number } | null;
  rows: { position: number; userId: number; username: string; avatar: string; timeMs: number }[];
}

export interface RushBoard {
  game: GameId;
  period: 'all' | 'week';
  me: { score: number; pieces: number } | null;
  rows: { position: number; userId: number; username: string; avatar: string; score: number; pieces: number }[];
}

export interface ArenaInfo {
  waiting: number;
  playing: number;
  online: number;
  royaleRounds: number[];
  rush: { durationMs: number; sizes: number[] };
  privateModes: number[];
  attack: { cost: number; maxEnergy: number };
  pictures: string[];
}

export type ItemType = 'avatar' | 'frame' | 'table' | 'emote';

export interface CoinPackage {
  id: string;
  name: string;
  coins: number;
  bonus: number;
  priceCents: number;
  badge?: string;
  /** Extra percent from a running campaign (already in bonus). */
  campaignPct?: number;
  /** Picture uploaded in the admin panel (else the built-in pile). */
  image?: string | null;
}

export interface GemPackage {
  id: string;
  name: string;
  gems: number;
  bonus: number;
  priceCents: number;
  badge?: string;
  campaignPct?: number;
  image?: string | null;
}

/** Gold bought with gems. */
export interface GoldOffer {
  id: string;
  name: string;
  coins: number;
  gems: number;
  badge?: string;
}

export interface CoinStore {
  devPurchases: boolean;
  currency: string;
  packages: CoinPackage[];
  gemPackages: GemPackage[];
  goldOffers: GoldOffer[];
}

export interface PurchaseRecord {
  id: string;
  packageId: string;
  coins: number;
  gems: number;
  priceCents: number;
  currency: string;
  provider: string;
  status: string;
  createdAt: string;
}

export interface ShopItem {
  id: string;
  type: ItemType;
  name: string;
  description: string;
  /** Gold price (0 on gem-only items). */
  price: number;
  /** Gem price; null = not sold for gems. */
  gemPrice: number | null;
  /** Gem-only (premium) item. */
  premium: boolean;
  value: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'priceless';
  owned: boolean;
  equipped: boolean;
  /** Running campaign discount (percent) and the prices before it. */
  salePct?: number;
  basePrice?: number;
  baseGemPrice?: number | null;
}

/** A market bundle (Kampanyalar): items sold together for gems. */
/** Hızlı Oyun: the games ticked and each game's mode and size. */
export interface QuickPrefs {
  games: GameId[];
  cfg: Partial<Record<GameId, { ranked: boolean; size: number }>>;
}

export interface ShopBundle {
  id: string;
  name: Record<string, string>;
  description: Record<string, string>;
  badge: Record<string, string> | null;
  image: string | null;
  endsAt: string | null;
  gems: number;
  worth: number;
  savePct: number;
  /** What this player pays now (owned items off); 0 = owns everything. */
  price: number;
  ownedCount: number;
  items: { id: string; type: ItemType; name: string; value: string; rarity: ShopItem['rarity']; gems: number; owned: boolean }[];
}

export type QuestPeriod = 'daily' | 'weekly' | 'monthly';

export interface QuestBoard {
  period: QuestPeriod;
  key: string;
  endsAt: number;
  bonusGems?: number;
  quests: Quest[];
}

export interface AudioSettings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  uiVolume: number;
  muted: boolean;
  language: string;
}

export interface RewardSummary {
  dailyAvailable: boolean;
  streak?: number;
  trackDay?: number;
  dailyGems?: number;
  questsReady: number;
  readyByPeriod: Record<QuestPeriod, number>;
  questsDone: number;
  questsTotal: number;
}

/** "Günün Oyunu": the same randomly chosen game for everyone today. */
export interface DailyChallenge {
  day: string;
  game: GameId;
  seed: number;
  /** jigsaw: pieces · sudoku: empty cells · memory: cards */
  size: number;
  picture: string | null;
}

export interface DailyChallengeRun {
  day: string;
  game: GameId;
  /** abandoned = started but never finished (the day's attempt is used up). */
  status: 'finished' | 'abandoned';
  startedAt: number;
  timeMs: number | null;
  mistakes: number;
  finishCoins: number;
  rank: number | null;
  total: number | null;
}

export interface DailyChallengeReward {
  day: string;
  game: GameId;
  timeMs: number;
  rank: number;
  total: number;
  coins: number;
  gems: number;
}

export interface DailyChallengeState extends Omit<DailyChallenge, 'seed'> {
  /** Hidden (null) until today's attempt is started: the board is revealed by startDailyChallenge(). */
  seed: number | null;
  nextResetAt: number;
  finishCoins: number;
  rewards: { label: string; coins: number; gems: number }[];
  /** Rank prizes are full from this many finishers on; fewer finishers get a share. */
  fullField?: number;
  total: number;
  me: DailyChallengeRun | null;
  rows: { position: number; userId: number; username: string; avatar: string; timeMs: number; mistakes: number }[];
  pending: DailyChallengeReward[];
  /** Earlier days' results become final (and claimable) at this time; null if nothing is waiting. */
  resultsAt: number | null;
}

export interface DailyChallengeFinish {
  run: DailyChallengeRun;
  coins: number;
  user: UserProfile;
}

export interface DailyState {
  canClaim: boolean;
  streak: number;
  dayIndex: number;
  /** Day of the 7-day track (1..7); it follows the calendar, missed days are skipped. */
  trackDay?: number;
  /** Track days (0-based) already collected. */
  claimedDays?: number[];
  todayCoins: number;
  todayGems?: number;
  day7Gems?: number;
  rewards: number[];
  nextResetAt: number;
}

export interface Quest {
  id: string;
  title: string;
  icon: string;
  target: number;
  coins: number;
  xp: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface ClaimResult {
  coins: number;
  xp?: number;
  streak?: number;
  user: UserProfile;
}

export function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function writeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Adds the bearer token to API requests. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = readToken();
  if (token && req.url.startsWith(API_URL)) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req);
};

/** Turns a Nest error response into one readable sentence (server messages are Turkish). */
export type SupportCategory = 'bug' | 'account' | 'payment' | 'suggestion' | 'other';
export interface SupportTicket {
  id: number;
  category: SupportCategory;
  message: string;
  /** open: waiting for the team · answered: the team wrote · closed: solved */
  status: 'open' | 'answered' | 'closed';
  createdAt: string;
  updatedAt: string;
  /** The conversation after the first message, oldest first. */
  messages: { id: number; from: 'user' | 'team'; text: string; createdAt: string }[];
}

export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return translate('social.errNetwork');
    const msg = err.error?.message;
    if (Array.isArray(msg)) return msg.map((m) => translateServer(String(m))).join(' ');
    if (typeof msg === 'string') return translateServer(msg);
  }
  return translate('social.errUnknown');
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  register(body: { username: string; password: string; email: string; invite?: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/register`, body, langHeader());
  }

  providers(): Observable<AuthProviders> {
    return this.http.get<AuthProviders>(`${API_URL}/auth/providers`);
  }

  socialLogin(provider: 'google' | 'facebook', token: string, invite?: string): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/${provider}`, { token, invite });
  }

  /** "Şifremi unuttum": a code to the account's e-mail, then code + new password. */
  forgot(login: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/auth/forgot`, { login }, langHeader());
  }

  // ------------------------------------------------------------ support ("Destek")

  supportTickets(): Observable<{ tickets: SupportTicket[]; openLimit: number }> {
    return this.http.get<{ tickets: SupportTicket[]; openLimit: number }>(`${API_URL}/support`);
  }

  sendSupport(body: { category: SupportCategory; message: string; device: string }): Observable<{ ticket: SupportTicket }> {
    return this.http.post<{ ticket: SupportTicket }>(`${API_URL}/support`, body);
  }

  replySupport(id: number, text: string): Observable<{ ticket: SupportTicket }> {
    return this.http.post<{ ticket: SupportTicket }>(`${API_URL}/support/${id}/reply`, { text });
  }

  closeSupport(id: number): Observable<{ ticket: SupportTicket }> {
    return this.http.post<{ ticket: SupportTicket }>(`${API_URL}/support/${id}/close`, {});
  }

  reset(body: { login: string; code: string; password: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/reset`, body);
  }

  setEmail(email: string, password?: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/auth/email`, { email, password }, langHeader());
  }

  emailCode(): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/auth/email/code`, {}, langHeader());
  }

  verifyEmail(code: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/auth/email/verify`, { code });
  }

  onboarded(): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/auth/onboarded`, {});
  }

  login(body: { login: string; password: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/login`, body);
  }

  me(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${API_URL}/auth/me`);
  }

  /** A bot match starts: spends one energy and returns the ticket for its result. */
  startMatch(gameType: GameId, mode: number, bots?: BotLevel[]): Observable<StartMatchResponse> {
    return this.http.post<StartMatchResponse>(`${API_URL}/matches/start`, { gameType, mode, bots });
  }

  /** Memory bot match: turn a card up; the server answers with its face (it keeps the deck). */
  /** Memory bot match: every face once, for the 2 s look before the countdown. */
  memoryPreview(ticketId: string): Observable<{ faces: number[] }> {
    return this.http.post<{ faces: number[] }>(`${API_URL}/matches/preview`, { ticketId });
  }

  flipCard(ticketId: string, card: number, t: number): Observable<{ face: number }> {
    return this.http.post<{ face: number }>(`${API_URL}/matches/flip`, { ticketId, card, t: Math.max(0, Math.round(t)) });
  }

  /** Günün Oyunu memory: turn a card up (timed by the server). */
  flipDailyCard(card: number): Observable<{ face: number }> {
    return this.http.post<{ face: number }>(`${API_URL}/daily-challenge/flip`, { card });
  }

  submitMatch(body: SubmitMatchRequest): Observable<SubmitMatchResponse> {
    return this.http.post<SubmitMatchResponse>(`${API_URL}/matches`, body);
  }

  history(limit = 15, game?: GameId): Observable<MatchSummary[]> {
    return this.http.get<MatchSummary[]>(`${API_URL}/matches/mine`, { params: { limit, ...(game ? { game } : {}) } });
  }

  match(id: number): Observable<MatchDetail> {
    return this.http.get<MatchDetail>(`${API_URL}/matches/${id}`);
  }

  stats(game?: GameId): Observable<PlayerStats> {
    return this.http.get<PlayerStats>(`${API_URL}/matches/stats`, { params: game ? { game } : {} });
  }

  leaderboard(game: GameId, mode: number, limit = 10): Observable<LeaderboardRow[]> {
    return this.http.get<LeaderboardRow[]>(`${API_URL}/leaderboard`, { params: { game, mode, limit } });
  }

  /** tier: one league (Bronz … Elmas); positions stay the overall ones. */
  ratingLadder(game: GameId, limit = 10, tier?: string): Observable<RatingRow[]> {
    return this.http.get<RatingRow[]>(`${API_URL}/leaderboard/rating`, { params: { game, limit, ...(tier ? { tier } : {}) } });
  }

  coinStore(): Observable<CoinStore> {
    return this.http.get<CoinStore>(`${API_URL}/shop/coins`);
  }

  buyCoins(packageId: string, requestId?: string): Observable<{ orderId: string; coinsAdded: number; user: UserProfile }> {
    return this.http.post<{ orderId: string; coinsAdded: number; user: UserProfile }>(
      `${API_URL}/shop/coins/${packageId}/purchase`,
      { requestId },
    );
  }

  rewardSummary(): Observable<RewardSummary> {
    return this.http.get<RewardSummary>(`${API_URL}/rewards/summary`);
  }

  // ------------------------------------------------------------ günün oyunu

  dailyChallenge(): Observable<DailyChallengeState> {
    return this.http.get<DailyChallengeState>(`${API_URL}/daily-challenge`);
  }

  startDailyChallenge(): Observable<DailyChallenge & { startedAt: number }> {
    return this.http.post<DailyChallenge & { startedAt: number }>(`${API_URL}/daily-challenge/start`, {});
  }

  /** sudoku: send the solved `grid` (81 digits) · memory: send `flips`, every turn as [card, card]. */
  finishDailyChallenge(body: { timeMs: number; mistakes: number; moves: number; grid?: number[]; flips?: number[][]; joins?: number[] }): Observable<DailyChallengeFinish> {
    return this.http.post<DailyChallengeFinish>(`${API_URL}/daily-challenge/finish`, body);
  }

  claimDailyChallenge(): Observable<{ claimed: DailyChallengeReward[]; user: UserProfile }> {
    return this.http.post<{ claimed: DailyChallengeReward[]; user: UserProfile }>(`${API_URL}/daily-challenge/claim`, {});
  }

  daily(): Observable<DailyState> {
    return this.http.get<DailyState>(`${API_URL}/rewards/daily`);
  }

  claimDaily(): Observable<ClaimResult> {
    return this.http.post<ClaimResult>(`${API_URL}/rewards/daily/claim`, {});
  }

  quests(period: QuestPeriod): Observable<QuestBoard> {
    return this.http.get<QuestBoard>(`${API_URL}/rewards/quests`, { params: { period } });
  }

  claimQuest(period: QuestPeriod, id: string): Observable<ClaimResult> {
    return this.http.post<ClaimResult>(`${API_URL}/rewards/quests/${id}/claim`, {}, { params: { period } });
  }

  settings(): Observable<AudioSettings> {
    return this.http.get<AudioSettings>(`${API_URL}/settings`);
  }

  /** Hızlı Oyun choices saved on the account. */
  quickPrefs(): Observable<QuickPrefs> {
    return this.http.get<QuickPrefs>(`${API_URL}/settings/quick`);
  }

  saveQuickPrefs(prefs: QuickPrefs): Observable<QuickPrefs> {
    return this.http.put<QuickPrefs>(`${API_URL}/settings/quick`, prefs);
  }

  saveSettings(patch: Partial<AudioSettings>): Observable<AudioSettings> {
    return this.http.put<AudioSettings>(`${API_URL}/settings`, patch);
  }

  purchases(): Observable<PurchaseRecord[]> {
    return this.http.get<PurchaseRecord[]>(`${API_URL}/shop/purchases`);
  }

  shop(): Observable<ShopItem[]> {
    return this.http.get<ShopItem[]>(`${API_URL}/shop`);
  }

  /** expectedCost: the price shown to the player; the server refuses if it changed meanwhile. */
  bundles(): Observable<ShopBundle[]> {
    return this.http.get<ShopBundle[]>(`${API_URL}/shop/bundles`);
  }

  buyBundle(id: string, expectedCost: number): Observable<{ items: string[]; user: UserProfile }> {
    return this.http.post<{ items: string[]; user: UserProfile }>(`${API_URL}/shop/bundles/${id}/buy`, { expectedCost });
  }

  buy(itemId: string, currency: 'coins' | 'gems' = 'coins', expectedCost?: number): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/${itemId}/buy`, { currency, expectedCost });
  }

  /** Buy an item for a friend: it goes to their Posta kutusu. */
  gift(itemId: string, friendId: number, currency: 'coins' | 'gems', expectedCost?: number): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/${itemId}/gift`, { friendId, currency, expectedCost });
  }

  /** Gem packages use the same purchase endpoint as coin packages. */
  buyGems(packageId: string, requestId?: string): Observable<{ orderId: string; gemsAdded: number; user: UserProfile }> {
    return this.http.post<{ orderId: string; gemsAdded: number; user: UserProfile }>(`${API_URL}/shop/coins/${packageId}/purchase`, { requestId });
  }

  buyEnergy(offer: 'coins' | 'gems'): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/energy/buy`, { offer });
  }

  friends(): Observable<FriendsList> {
    return this.http.get<FriendsList>(`${API_URL}/friends`);
  }

  friendsPing(): Observable<{ incoming: number; mail?: number; dm?: number; invites: LobbyInvite[] }> {
    return this.http.post<{ incoming: number; mail?: number; dm?: number; invites: LobbyInvite[] }>(`${API_URL}/friends/ping`, {});
  }

  friendRequest(username: string): Observable<FriendsList> {
    return this.http.post<FriendsList>(`${API_URL}/friends/request`, { username });
  }

  friendAccept(requestId: number): Observable<FriendsList> {
    return this.http.post<FriendsList>(`${API_URL}/friends/${requestId}/accept`, {});
  }

  friendRemove(requestId: number): Observable<FriendsList> {
    return this.http.delete<FriendsList>(`${API_URL}/friends/${requestId}`);
  }

  inviteFriend(friendId: number, code: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/friends/invite/${friendId}`, { code });
  }

  dismissInvite(fromId: number): Observable<{ invites: LobbyInvite[] }> {
    return this.http.post<{ invites: LobbyInvite[] }>(`${API_URL}/friends/invites/${fromId}/dismiss`, {});
  }

  /** Gold for gems. */
  exchangeGold(offerId: string): Observable<{ coinsAdded: number; user: UserProfile }> {
    return this.http.post<{ coinsAdded: number; user: UserProfile }>(`${API_URL}/shop/gold/${offerId}/exchange`, {});
  }

  equip(itemId: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/${itemId}/equip`, {});
  }

  saveReplay(matchId: number, durationMs: number, data: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/matches/${matchId}/replay`, { durationMs, data });
  }

  replay(matchId: number, userId: number): Observable<ReplayResponse> {
    return this.http.get<ReplayResponse>(`${API_URL}/matches/${matchId}/replay/${userId}`);
  }

  arenaInfo(): Observable<ArenaInfo> {
    return this.http.get<ArenaInfo>(`${API_URL}/arena/info`);
  }

  dailyBoard(game: GameId, limit = 20): Observable<DailyBoard> {
    return this.http.get<DailyBoard>(`${API_URL}/arena/daily`, { params: { game, limit } });
  }

  rushBoard(game: GameId, period: 'all' | 'week' = 'all', limit = 20): Observable<RushBoard> {
    return this.http.get<RushBoard>(`${API_URL}/arena/rush`, { params: { game, period, limit } });
  }

  unequip(type: 'frame' | 'table'): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/unequip/${type}`, {});
  }
}
