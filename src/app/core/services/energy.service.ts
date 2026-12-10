import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService, errorMessage } from '../api/api.service';
import { AuthService } from './auth.service';

/**
 * Energy (⚡ oyun hakkı) on the client: the HUD counter with its countdown, the
 * "out of energy" window and buying more. The server decides; this only shows it.
 */
@Injectable({ providedIn: 'root' })
export class EnergyService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  /** Ticks every second so the countdowns move. */
  readonly now = signal(Date.now());
  readonly view = computed(() => this.auth.user()?.energy ?? null);
  readonly current = computed(() => this.view()?.current ?? 0);
  readonly max = computed(() => this.view()?.max ?? 5);
  /** ms until the next +1 (null when full). */
  readonly nextIn = computed(() => {
    const v = this.view();
    return v?.nextAt ? Math.max(0, v.nextAt - this.now()) : null;
  });
  readonly resetIn = computed(() => Math.max(0, (this.view()?.resetAt ?? 0) - this.now()));

  /** The window: 'info' from the HUD, 'gate' before a match with no energy. */
  readonly modal = signal<'info' | 'gate' | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private resolveGate?: (play: boolean) => void;
  private refreshing = false;

  constructor() {
    setInterval(() => {
      this.now.set(Date.now());
      // A point (or the daily top-up) arrived: get the new count from the server.
      const v = this.view();
      const due = v && ((v.nextAt !== null && v.nextAt <= Date.now()) || v.resetAt <= Date.now());
      if (due && !this.refreshing) {
        this.refreshing = true;
        this.auth.refresh();
        setTimeout(() => (this.refreshing = false), 5000);
      }
    }, 1000);
  }

  open(): void {
    this.error.set(null);
    this.modal.set('info');
  }

  /**
   * Before a match: resolves true to play. With energy left it resolves at once;
   * with none it asks (buy more / play as practice / cancel).
   * Bot matches are practice and never ask.
   */
  gate(): Promise<boolean> {
    if (!this.auth.user() || this.current() > 0) return Promise.resolve(true);
    this.error.set(null);
    this.modal.set('gate');
    return new Promise((resolve) => (this.resolveGate = resolve));
  }

  buy(offer: 'coins' | 'gems'): void {
    this.busy.set(true);
    this.error.set(null);
    this.api.buyEnergy(offer).subscribe({
      next: (user) => {
        this.auth.setUser(user);
        this.busy.set(false);
        if (this.modal() === 'gate') this.finish(true);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  /** Play without energy: the match counts but pays no XP or gold. */
  practice(): void {
    this.finish(true);
  }

  close(): void {
    this.finish(false);
  }

  private finish(play: boolean): void {
    this.modal.set(null);
    this.resolveGate?.(play);
    this.resolveGate = undefined;
  }
}

/** 5400000 → "1:30:00", 65000 → "1:05". */
export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}
