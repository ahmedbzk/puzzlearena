import { HttpClient, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Local NestJS server (see /server). Will come from build config for the Steam build. */
export const API_URL = 'http://localhost:3000/api';
const TOKEN_KEY = 'pa.token';

export interface EquippedItem {
  id: string;
  value: string;
}

export type GameId = 'jigsaw' | 'sudoku' | 'memory';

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
  xp: number;
  level: number;
  levelStartXp: number;
  nextLevelXp: number;
  games: Record<GameId, GameRating>;
  steamLinked: boolean;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface SubmitMatchRequest {
  gameType: GameId;
  ranked: boolean;
  mode: number;
  pieceCount: number;
  seed: number;
  picture: string;
  startedAt: string;
  stats: { moves: number; previewUsed: boolean; ghostUsed: boolean; edgesUsed: boolean };
  standings: { isPlayer: boolean; name: string; avatar?: string; finishedAt: number | null; progress: number }[];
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
  user: UserProfile;
}

export interface MatchSummary {
  matchId: number;
  gameType: string;
  ranked: boolean;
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
  name: string;
  avatar: string;
  isBot: boolean;
  isMe: boolean;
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

export type ItemType = 'avatar' | 'frame' | 'table' | 'emote';

export interface CoinPackage {
  id: string;
  name: string;
  coins: number;
  bonus: number;
  priceCents: number;
  badge?: string;
}

export interface CoinStore {
  devPurchases: boolean;
  currency: string;
  packages: CoinPackage[];
}

export interface PurchaseRecord {
  id: string;
  packageId: string;
  coins: number;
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
  price: number;
  value: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  owned: boolean;
  equipped: boolean;
}

export type QuestPeriod = 'daily' | 'weekly' | 'monthly';

export interface QuestBoard {
  period: QuestPeriod;
  key: string;
  endsAt: number;
  quests: Quest[];
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  uiVolume: number;
  muted: boolean;
  language: 'tr' | 'en';
}

export interface RewardSummary {
  dailyAvailable: boolean;
  questsReady: number;
  readyByPeriod: Record<QuestPeriod, number>;
  questsDone: number;
  questsTotal: number;
}

export interface DailyState {
  canClaim: boolean;
  streak: number;
  dayIndex: number;
  todayCoins: number;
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

/** Turns a Nest error response into one readable Turkish sentence. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Sunucuya ulaşılamadı. Sunucu çalışıyor mu?';
    const msg = err.error?.message;
    if (Array.isArray(msg)) return msg.join(' ');
    if (typeof msg === 'string') return msg;
  }
  return 'Beklenmeyen bir hata oluştu.';
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  register(body: { username: string; password: string; email?: string; avatar?: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/register`, body);
  }

  login(body: { login: string; password: string }): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${API_URL}/auth/login`, body);
  }

  me(): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${API_URL}/auth/me`);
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

  ratingLadder(game: GameId, limit = 10): Observable<RatingRow[]> {
    return this.http.get<RatingRow[]>(`${API_URL}/leaderboard/rating`, { params: { game, limit } });
  }

  coinStore(): Observable<CoinStore> {
    return this.http.get<CoinStore>(`${API_URL}/shop/coins`);
  }

  buyCoins(packageId: string): Observable<{ orderId: string; coinsAdded: number; user: UserProfile }> {
    return this.http.post<{ orderId: string; coinsAdded: number; user: UserProfile }>(
      `${API_URL}/shop/coins/${packageId}/purchase`,
      {},
    );
  }

  rewardSummary(): Observable<RewardSummary> {
    return this.http.get<RewardSummary>(`${API_URL}/rewards/summary`);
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

  saveSettings(patch: Partial<AudioSettings>): Observable<AudioSettings> {
    return this.http.put<AudioSettings>(`${API_URL}/settings`, patch);
  }

  purchases(): Observable<PurchaseRecord[]> {
    return this.http.get<PurchaseRecord[]>(`${API_URL}/shop/purchases`);
  }

  shop(): Observable<ShopItem[]> {
    return this.http.get<ShopItem[]>(`${API_URL}/shop`);
  }

  buy(itemId: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/${itemId}/buy`, {});
  }

  equip(itemId: string): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/${itemId}/equip`, {});
  }

  unequip(type: 'frame' | 'table'): Observable<UserProfile> {
    return this.http.post<UserProfile>(`${API_URL}/shop/unequip/${type}`, {});
  }
}
