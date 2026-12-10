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

  close(): void {
    this.open.set(false);
    // Next time the list opens without the "new" marks.
    this.items.update((list) => list.map((n) => ({ ...n, read: true })));
  }

  private apply(r: NotificationList): void {
    this.emailRule.set(r.emailReminder !== false);
    this.items.set(r.items);
    this.unread.set(r.unread);
    this.loaded.set(true);
  }
}
