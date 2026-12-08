import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, CoinStore, GemPackage, GoldOffer, errorMessage } from '../api/api.service';
import { AuthService } from './auth.service';
import { EnergyService } from './energy.service';

/** What the player tried to pay for. */
export interface ShortfallRequest {
  currency: 'coins' | 'gems';
  price: number;
  /** The same thing priced in gems (market items with both prices). */
  altGems?: number | null;
  /** Pay with gems instead (shown when the player has enough gems). */
  onAltGems?: () => void;
  /** Try again once the balance covers the price (after a gold exchange). */
  onRetry?: () => void;
}

/**
 * "Not enough gold/gems" pop-up: shows how much is missing and the quickest way to get it:
 * pay the gem price instead, change gems into gold, or go to the gem shop.
 */
@Injectable({ providedIn: 'root' })
export class ShortfallService {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private energy = inject(EnergyService);

  readonly request = signal<ShortfallRequest | null>(null);
  readonly store = signal<CoinStore | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** Set after a gold exchange: the "buy now" step. */
  readonly exchanged = signal<number | null>(null);

  readonly have = computed(() => {
    const r = this.request();
    const u = this.auth.user();
    if (!r || !u) return 0;
    return r.currency === 'gems' ? u.gems : u.coins;
  });
  readonly missing = computed(() => Math.max(0, (this.request()?.price ?? 0) - this.have()));
  readonly gems = computed(() => this.auth.user()?.gems ?? 0);

  /** The smallest gold offer that covers the gap (or the biggest one). */
  readonly goldOffer = computed<GoldOffer | null>(() => {
    const r = this.request();
    const offers = [...(this.store()?.goldOffers ?? [])].sort((a, b) => a.coins - b.coins);
    if (!r || r.currency !== 'coins' || !offers.length) return null;
    return offers.find((o) => o.coins >= this.missing()) ?? offers[offers.length - 1];
  });

  /** The smallest gem pack that covers the gems still needed. */
  readonly gemPack = computed<GemPackage | null>(() => {
    const r = this.request();
    const need = r?.currency === 'gems' ? this.missing() : Math.max(0, (this.goldOffer()?.gems ?? 0) - this.gems());
    const packs = [...(this.store()?.gemPackages ?? [])].sort((a, b) => a.gems + a.bonus - (b.gems + b.bonus));
    if (!packs.length || need <= 0) return null;
    return packs.find((p) => p.gems + p.bonus >= need) ?? packs[packs.length - 1];
  });

  open(req: ShortfallRequest): void {
    this.error.set(null);
    this.exchanged.set(null);
    this.request.set(req);
    if (!this.store()) this.api.coinStore().subscribe({ next: (s) => this.store.set(s), error: () => undefined });
  }

  /**
   * Checks the balance before paying: false (and the pop-up opens) when it does not cover the price.
   */
  check(req: ShortfallRequest): boolean {
    const u = this.auth.user();
    if (!u) return true;
    const have = req.currency === 'gems' ? u.gems : u.coins;
    if (have >= req.price) return true;
    this.open(req);
    return false;
  }

  close(): void {
    this.request.set(null);
    this.exchanged.set(null);
  }

  payWithGems(): void {
    const r = this.request();
    this.close();
    r?.onAltGems?.();
  }

  exchange(): void {
    const offer = this.goldOffer();
    if (!offer || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.api.exchangeGold(offer.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.busy.set(false);
        this.exchanged.set(res.coinsAdded);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  retry(): void {
    const r = this.request();
    this.close();
    r?.onRetry?.();
  }

  goGems(): void {
    this.close();
    // Leaving for another page: a pop-up behind this one (energy) must not stay over it.
    if (this.energy.modal()) this.energy.close();
    void this.router.navigate(['/market'], { queryParams: { tab: 'gems' } });
  }

  goPlay(): void {
    this.close();
    // Leaving for another page: a pop-up behind this one (energy) must not stay over it.
    if (this.energy.modal()) this.energy.close();
    void this.router.navigate(['/']);
  }
}
