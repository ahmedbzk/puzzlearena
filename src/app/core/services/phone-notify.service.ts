import { Injectable, effect, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { AuthService } from './auth.service';
import { translate } from '../i18n/i18n.service';

/** Fixed ids: scheduling one again replaces the old one. */
const ID = { energy: 101, daily: 102, missYou: 103 } as const;
const HOUR = 3_600_000;
/** "Seni özledik" comes this long after the last time the game was open. */
const MISS_YOU_MS = 3 * 24 * HOUR;

/**
 * Reminders the phone shows while the game is closed (Android app only): energy full again,
 * the daily reward is ready, and a "we miss you" after 3 days away. They are made on the
 * phone itself, so they need no push server; each visit moves them forward.
 */
@Injectable({ providedIn: 'root' })
export class PhoneNotifyService {
  private readonly auth = inject(AuthService);
  private readonly native = Capacitor.isNativePlatform();
  private allowed: boolean | null = null;

  constructor() {
    if (!this.native) return;
    // Energy: rescheduled whenever the server's view of it changes (a match, a refill...).
    effect(() => {
      const e = this.auth.user()?.energy;
      if (e) void this.energy(e.fullAt ?? null);
    });
  }

  /** Asks once for permission (Android 13+ shows the system dialog), then keeps the answer. */
  private async ok(): Promise<boolean> {
    if (!this.native) return false;
    if (this.allowed !== null) return this.allowed;
    try {
      let p = await LocalNotifications.checkPermissions();
      if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await LocalNotifications.requestPermissions();
      this.allowed = p.display === 'granted';
    } catch {
      this.allowed = false;
    }
    return this.allowed;
  }

  private async put(id: number, at: number | null, titleKey: string, bodyKey: string): Promise<void> {
    if (!(await this.ok())) return;
    try {
      await LocalNotifications.cancel({ notifications: [{ id }] });
      if (at === null || at <= Date.now() + 60_000) return;
      await LocalNotifications.schedule({
        notifications: [{ id, title: translate(titleKey), body: translate(bodyKey), schedule: { at: new Date(at), allowWhileIdle: true } }],
      });
    } catch {
      /* a phone that refuses: the game works the same without reminders */
    }
  }

  /** Energy full again (null: already full, nothing to tell). */
  energy(fullAt: number | null): Promise<void> {
    return this.put(ID.energy, fullAt, 'notify.energyTitle', 'notify.energyBody');
  }

  /**
   * Called by the lobby with the reward summary. The reward resets at Turkey midnight
   * (`resetAt`); the reminder comes at noon: today's if it is still waiting and noon is ahead,
   * otherwise tomorrow's. Also moves "Seni özledik" 3 days ahead.
   */
  visit(dailyAvailable: boolean, resetAt: number): void {
    if (!this.native) return;
    const todayNoon = resetAt - 12 * HOUR;
    const at = dailyAvailable && Date.now() < todayNoon ? todayNoon : resetAt + 12 * HOUR;
    void this.put(ID.daily, at, 'notify.dailyTitle', 'notify.dailyBody');
    void this.put(ID.missYou, Date.now() + MISS_YOU_MS, 'notify.missTitle', 'notify.missBody');
  }
}
