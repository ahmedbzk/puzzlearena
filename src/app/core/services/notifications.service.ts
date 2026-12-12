import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { API_URL } from '../api/api.service';
import { LocalText } from '../live/live.service';
import { AuthService } from './auth.service';

export interface AppNotification {
  id: number;
  /** admin | campaign | system */
  kind: string;
  title: LocalText;
  body: LocalText;
  /** In-app route the notification opens. */
  route: string | null;
  createdAt: number;
  read: boolean;
  /** The player may delete it (the team can send compulsory ones). */
  dismissible: boolean;
}

interface NotificationList {
  items: AppNotification[];
  unread: number;
  /** The panel can switch the e-mail reminder off. */
  emailReminder?: boolean;
}

/** Checked this often while signed in (the bell's red dot). */
const POLL_MS = 60_000;

/**
 * The bell: notifications sent from the admin panel (to one player, some or everyone) and one
 * per running campaign. Opening the bell reads them all, which takes the red dot away.
 */
@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  readonly items = signal<AppNotification[]>([]);
  readonly unread = signal(0);
  readonly open = signal(false);
  readonly loaded = signal(false);
  /** Panel rule: the e-mail reminder is on. */
  private readonly emailRule = signal(true);
  /** The e-mail reminder sits at the top of the list until the address is confirmed. */
  readonly emailReminder = computed(() => {
    const u = this.auth.user();
    return this.emailRule() && !!u && !u.emailVerified;
  });
  /** Number on the bell: unread notifications, plus the e-mail reminder while it stands. */
  readonly badge = computed(() => this.unread() + (this.emailReminder() ? 1 : 0));
  private timer?: ReturnType<typeof setInterval>;

  constructor() {
    effect(
      () => {
        const signedIn = this.auth.loggedIn();
        untracked(() => {
          clearInterval(this.timer);
          if (!signedIn) {
            this.items.set([]);
            this.unread.set(0);
            this.loaded.set(false);
            return;
          }
          this.refresh();
          this.timer = setInterval(() => this.refresh(), POLL_MS);
        });
      },
      { allowSignalWrites: true },
    );
  }

  refresh(): void {
    this.http.get<NotificationList>(`${API_URL}/notifications`).subscribe({ next: (r) => this.apply(r), error: () => undefined });
  }

  /** Opens the bell; what is listed counts as read (the list keeps its "new" marks until closed). */
  show(): void {
    this.open.set(true);
    if (!this.unread()) return;
    this.http.post<NotificationList>(`${API_URL}/notifications/read-all`, {}).subscribe({
      next: (r) => this.unread.set(r.unread),
      error: () => undefined,
    });
  }

  /** Deletes one notification from the bell (removed at once, the server confirms). */
  dismiss(id: number): void {
    this.items.update((list) => list.filter((n) => n.id !== id));
    this.http.delete<NotificationList>(`${API_URL}/notifications/${id}`).subscribe({ next: (r) => this.applyKeepMarks(r), error: () => this.refresh() });
  }

  /** Deletes every notification the player may delete. */
  dismissAll(): void {
    this.items.update((list) => list.filter((n) => !n.dismissible));
    this.http.delete<NotificationList>(`${API_URL}/notifications`).subscribe({ next: (r) => this.applyKeepMarks(r), error: () => this.refresh() });
  }

  close(): void {
    this.open.set(false);
    // Next time the list opens without the "new" marks.
    this.items.update((list) => list.map((n) => ({ ...n, read: true })));
  }

  /** After a delete while the bell is open: the list keeps its "new" marks until it closes. */
  private applyKeepMarks(r: NotificationList): void {
    const seen = new Map(this.items().map((n) => [n.id, n.read]));
    this.items.set(r.items.map((n) => ({ ...n, read: seen.get(n.id) ?? n.read })));
    this.unread.set(r.unread);
  }

  private apply(r: NotificationList): void {
    this.emailRule.set(r.emailReminder !== false);
    this.items.set(r.items);
    this.unread.set(r.unread);
    this.loaded.set(true);
  }
}
