import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL, GameId, UserProfile } from '../api/api.service';

export type SeasonTrack = 'free' | 'premium';

/** One reward on the pass: coins or a season-only cosmetic. */
export interface SeasonReward {
  kind: 'coins' | 'item';
  amount?: number;
  itemId?: string;
  name: string;
  /** '🪙' for coins; emoji (avatar/emote) or CSS gradient (frame/table) for items. */
  value: string;
  type: 'coins' | 'avatar' | 'frame' | 'table' | 'emote';
  rarity: 'common' | 'rare' | 'epic' | 'legendary' | 'priceless';
}

export interface SeasonTier {
  tier: number;
  free: SeasonReward;
  premium: SeasonReward;
  freeClaimed: boolean;
  premiumClaimed: boolean;
  unlocked: boolean;
}

export interface SeasonLeagueResult {
  gameType: GameId;
  finalRating: number;
  peakRating: number;
  tier: string;
  rewardCoins: number;
}

export interface SeasonView {
  key: string;
  name: string;
  endsAt: number;
  xp: number;
  /** Highest tier reached (0 … maxTier). */
  tier: number;
  maxTier: number;
  xpPerTier: number;
  premium: boolean;
  premiumPrice: number;
  tiers: SeasonTier[];
  lastSeason: { key: string; name: string; results: SeasonLeagueResult[] } | null;
}

export interface SeasonUpdate {
  season: SeasonView;
  user: UserProfile;
}

export interface SeasonClaimResult extends SeasonUpdate {
  reward: SeasonReward;
}

@Injectable({ providedIn: 'root' })
export class SeasonService {
  private http = inject(HttpClient);

  current(): Observable<SeasonView> {
    return this.http.get<SeasonView>(`${API_URL}/seasons/current`);
  }

  buyPremium(): Observable<SeasonUpdate> {
    return this.http.post<SeasonUpdate>(`${API_URL}/seasons/premium`, {});
  }

  claim(tier: number, track: SeasonTrack): Observable<SeasonClaimResult> {
    return this.http.post<SeasonClaimResult>(`${API_URL}/seasons/claim/${tier}?track=${track}`, {});
  }
}
