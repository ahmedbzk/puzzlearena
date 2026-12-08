import { ChatService } from '../chat/chat.service';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, FriendsList, LobbyInvite, errorMessage } from '../api/api.service';
import { AuthService } from './auth.service';
import { CommunityService } from './community.service';

const PING_MS = 45_000;

/**
 * Friends on the client: a heartbeat (marks you online, fetches lobby invites and the
 * number of friend requests), the friends window, and joining a friend's lobby.
 */
@Injectable({ providedIn: 'root' })
export class FriendsService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private community = inject(CommunityService);
  private chat = inject(ChatService);

  readonly list = signal<FriendsList | null>(null);
  readonly incoming = signal(0);
  readonly invites = signal<LobbyInvite[]>([]);
  readonly open = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly onlineCount = computed(() => this.list()?.friends.filter((f) => f.online).length ?? 0);
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    // Heartbeat only while signed in.
    // Reacts only to sign-in / sign-out; the work inside writes signals (list, busy...),
    // which Angular 17 refuses inside an effect unless allowed.
    effect(
      () => {
        const signedIn = this.auth.loggedIn();
        untracked(() => {
          clearInterval(this.timer);
          if (!signedIn) {
            this.list.set(null);
            this.invites.set([]);
            return;
          }
          this.ping();
          this.load();
          this.timer = setInterval(() => this.ping(), PING_MS);
        });
      },
      { allowSignalWrites: true },
    );
  }

  show(): void {
    this.error.set(null);
    this.open.set(true);
    this.load();
  }

  load(): void {
    this.api.friends().subscribe({
      next: (l) => {
        this.list.set(l);
        this.incoming.set(l.incoming.length);
        this.invites.set(l.invites);
      },
      error: () => undefined,
    });
  }

  private ping(): void {
    this.api.friendsPing().subscribe({
      next: (r) => {
        this.incoming.set(r.incoming);
        this.invites.set(r.invites);
        if (r.mail !== undefined) this.community.mailUnread.set(r.mail);
        if (r.dm !== undefined && !this.chat.connected()) this.chat.pingUnread.set(r.dm);
      },
      error: () => undefined,
    });
  }

  request(username: string): void {
    this.run(this.api.friendRequest(username));
  }

  accept(requestId: number): void {
    this.run(this.api.friendAccept(requestId));
  }

  remove(requestId: number): void {
    this.run(this.api.friendRemove(requestId));
  }

  /** Invite a friend to the room you are in (by its code). */
  invite(friendId: number, code: string): Promise<boolean> {
    return new Promise((resolve) =>
      this.api.inviteFriend(friendId, code).subscribe({
        next: () => resolve(true),
        error: (err) => {
          this.error.set(errorMessage(err));
          resolve(false);
        },
      }),
    );
  }

  join(inv: LobbyInvite): void {
    this.dismiss(inv);
    this.open.set(false);
    this.router.navigate(['/arena'], { queryParams: { kind: 'private', code: inv.code, game: 'jigsaw' } });
  }

  dismiss(inv: LobbyInvite): void {
    this.invites.set(this.invites().filter((i) => i.fromId !== inv.fromId));
    this.api.dismissInvite(inv.fromId).subscribe({ error: () => undefined });
  }

  private run(req: ReturnType<ApiService['friends']>): void {
    this.busy.set(true);
    this.error.set(null);
    req.subscribe({
      next: (l) => {
        this.list.set(l);
        this.incoming.set(l.incoming.length);
        this.busy.set(false);
      },
      error: (err) => {
        this.error.set(errorMessage(err));
        this.busy.set(false);
      },
    });
  }
}
