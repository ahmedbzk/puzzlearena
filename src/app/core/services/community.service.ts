import { HttpClient } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL, UserProfile, errorMessage } from '../api/api.service';
import { AuthService } from './auth.service';

export type LocalText = Record<string, string>;

export interface PlayerCard {
  id: number;
  username: string;
  avatar: string;
  frame: string | null;
  level: number;
  since: number;
  online: boolean;
  played: number;
  wins: number;
  ratings: { game: string; rating: number; tier: string }[];
  me: boolean;
  friend: 'none' | 'sent' | 'received' | 'friends';
  friendRequestId: number | null;
  blocked: boolean;
  banned: boolean;
  showcase?: { id: string; tier: number }[];
  clan?: { id: number; name: string; tag: string; badge: string; color: string; role: string } | null;
}

export interface MailMessage {
  id: number;
  kind: string;
  title: LocalText;
  body: LocalText;
  coins: number;
  gems: number;
  energy: number;
  item: { id: string; name: string; type: string; value: string } | null;
  hasGift: boolean;
  createdAt: number;
  expiresAt: number | null;
  read: boolean;
  claimed: boolean;
}
export interface Inbox {
  messages: MailMessage[];
  unread: number;
}

export interface Referral {
  code: string;
  inviteeCoins: number;
  inviterCoins: number;
  inviterGems: number;
  level: number;
  maxRewards: number;
  rewarded: number;
  /** blocked: why the reward can't be taken (no confirmed e-mail, or made on your network). */
  invitees: { id: number; username: string; avatar: string; level: number; rewarded: boolean; ready: boolean; blocked?: 'verify' | 'network' | null }[];
}

export interface AchievementTier {
  tier: number;
  target: number;
  coins: number;
  gems: number;
  reached: boolean;
  claimed: boolean;
}
export interface Achievement {
  id: string;
  value: number;
  reached: number;
  total: number;
  tiers: AchievementTier[];
  ready: number;
}
export interface AchievementBoard {
  achievements: Achievement[];
  ready: number;
  /** Achievement ids picked for the player card. */
  showcase?: string[];
}

export type ReportReason = 'cheat' | 'abuse' | 'name' | 'other';
export type BlockedPlayer = { id: number; username: string; avatar: string };

/**
 * Community features on the client: player card (report / block), mail (Posta kutusu),
 * invite rewards, achievements and the one-time recovery code pop-up.
 */
@Injectable({ providedIn: 'root' })
export class CommunityService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  /** Unread mail (from the friends heartbeat and after every inbox call). */
  readonly mailUnread = signal(0);
  readonly inboxOpen = signal(false);
  /** Player card pop-up: user id + where it was opened (sent with a report). */
  readonly card = signal<{ id: number; context: string } | null>(null);
  readonly achievementsReady = signal(0);
  /** Players I blocked: their emotes are hidden in matches. */
  readonly blocked = signal<BlockedPlayer[]>([]);

  constructor() {
    effect(
      () => {
        const signedIn = this.auth.loggedIn();
        untracked(() => {
          if (!signedIn) {
            this.blocked.set([]);
            this.mailUnread.set(0);
            this.achievementsReady.set(0);
            return;
          }
          this.loadBlocks();
          this.refreshAchievements();
        });
      },
      { allowSignalWrites: true },
    );
  }

  isBlocked(userId: number | null | undefined): boolean {
    return !!userId && this.blocked().some((b) => b.id === userId);
  }

  openCard(id: number | null | undefined, context = ''): void {
    if (!id || id === this.auth.user()?.id) return;
    this.card.set({ id, context });
  }

  // ---------------------------------------------------------------- player card / block / report

  playerCard(id: number): Observable<PlayerCard> {
    return this.http.get<PlayerCard>(`${API_URL}/players/${id}`);
  }

  loadBlocks(): void {
    this.http.get<{ blocked: BlockedPlayer[] }>(`${API_URL}/blocks`).subscribe({ next: (r) => this.blocked.set(r.blocked), error: () => undefined });
  }

  block(id: number): Observable<{ blocked: BlockedPlayer[] }> {
    return this.track(this.http.post<{ blocked: BlockedPlayer[] }>(`${API_URL}/blocks/${id}`, {}));
  }

  unblock(id: number): Observable<{ blocked: BlockedPlayer[] }> {
    return this.track(this.http.delete<{ blocked: BlockedPlayer[] }>(`${API_URL}/blocks/${id}`));
  }

  private track(req: Observable<{ blocked: BlockedPlayer[] }>): Observable<{ blocked: BlockedPlayer[] }> {
    return new Observable((sub) =>
      req.subscribe({
        next: (r) => {
          this.blocked.set(r.blocked);
          sub.next(r);
          sub.complete();
        },
        error: (e) => sub.error(e),
      }),
    );
  }

  report(targetId: number, reason: ReportReason, note: string, context: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/reports`, { targetId, reason, note, context });
  }

  // ---------------------------------------------------------------- mail

  inbox(): Observable<Inbox> {
    return this.http.get<Inbox>(`${API_URL}/inbox`);
  }
  readMail(id: number): Observable<Inbox> {
    return this.http.post<Inbox>(`${API_URL}/inbox/${id}/read`, {});
  }
  readAllMail(): Observable<Inbox> {
    return this.http.post<Inbox>(`${API_URL}/inbox/read-all`, {});
  }
  claimMail(id: number): Observable<Inbox & { user: UserProfile }> {
    return this.http.post<Inbox & { user: UserProfile }>(`${API_URL}/inbox/${id}/claim`, {});
  }
  deleteMail(id: number): Observable<Inbox> {
    return this.http.delete<Inbox>(`${API_URL}/inbox/${id}`);
  }

  // ---------------------------------------------------------------- invites

  referral(): Observable<Referral> {
    return this.http.get<Referral>(`${API_URL}/referral`);
  }
  claimReferral(inviteeId: number): Observable<Referral & { user: UserProfile }> {
    return this.http.post<Referral & { user: UserProfile }>(`${API_URL}/referral/${inviteeId}/claim`, {});
  }
  /** The link a friend opens to sign up with my code. */
  inviteLink(code: string): string {
    return `${location.origin}${location.pathname}#/giris?davet=${encodeURIComponent(code)}`;
  }

  // ---------------------------------------------------------------- achievements

  setShowcase(ids: string[]): Observable<{ showcase: { id: string; tier: number }[] }> {
    return this.http.post<{ showcase: { id: string; tier: number }[] }>(`${API_URL}/achievements/showcase`, { ids });
  }
  achievements(): Observable<AchievementBoard> {
    return this.http.get<AchievementBoard>(`${API_URL}/achievements`);
  }
  claimAchievement(id: string, tier: number): Observable<AchievementBoard & { user: UserProfile }> {
    return this.http.post<AchievementBoard & { user: UserProfile }>(`${API_URL}/achievements/${id}/${tier}/claim`, {});
  }
  refreshAchievements(): void {
    this.achievements().subscribe({ next: (b) => this.achievementsReady.set(b.ready), error: () => undefined });
  }

  // ---------------------------------------------------------------- account

  changePassword(current: string, password: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/auth/password`, { current, password });
  }

  readonly errorText = errorMessage;
}
