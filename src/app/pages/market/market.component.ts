import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Observable } from 'rxjs';
import {
  ApiService,
  CoinPackage,
  CoinStore,
  ItemType,
  PurchaseRecord,
  ShopItem,
  UserProfile,
  errorMessage,
} from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { RARITY_LABEL, formatDateTime } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [AvatarComponent],
  templateUrl: './market.component.html',
  styleUrl: './market.component.scss',
})
export class MarketComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);

  readonly items = signal<ShopItem[] | null>(null);
  readonly tab = signal<ItemType | 'coins'>('avatar');
  readonly coinStore = signal<CoinStore | null>(null);
  readonly confirming = signal<CoinPackage | null>(null);
  readonly orders = signal<PurchaseRecord[]>([]);
  readonly dateTime = formatDateTime;
  /** Small coin pile per package (1 … 4 coins). */
  readonly piles = [[1], [1, 2], [1, 2, 3], [1, 2, 3, 4]];
  readonly busy = signal<string | null>(null);
  readonly toast = signal<{ text: string; error: boolean } | null>(null);
  readonly loadError = signal<string | null>(null);

  readonly tabs: { id: ItemType | 'coins'; label: string; icon: string; hint: string }[] = [
    { id: 'coins', label: 'Altın', icon: '🪙', hint: 'Altın paketleri' },
    { id: 'avatar', label: 'Avatarlar', icon: '😎', hint: 'Profil simgen' },
    { id: 'frame', label: 'Çerçeveler', icon: '⭕', hint: 'Avatar halkası' },
    { id: 'table', label: 'Masa Temaları', icon: '🟩', hint: 'Oyun masası rengi' },
    { id: 'emote', label: 'Emojiler', icon: '😂', hint: 'Maçta rakiplerine gönder' },
  ];

  readonly visible = computed(() => (this.items() ?? []).filter((i) => i.type === this.tab()));
  readonly rarity = RARITY_LABEL;
  private toastTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    if (this.route.snapshot.queryParamMap.get('tab') === 'coins') this.tab.set('coins');
    this.load();
    this.api.coinStore().subscribe({ next: (s) => this.coinStore.set(s) });
    this.loadOrders();
  }

  private loadOrders(): void {
    this.api.purchases().subscribe({ next: (o) => this.orders.set(o) });
  }

  price(cents: number): string {
    return `$${(cents / 100).toFixed(2)}`;
  }

  /** Coins per dollar compared to the smallest package, as a bonus percentage. */
  valueBonus(p: CoinPackage): number {
    const base = this.coinStore()?.packages[0];
    if (!base) return 0;
    const baseRate = (base.coins + base.bonus) / base.priceCents;
    return Math.round(((p.coins + p.bonus) / p.priceCents / baseRate - 1) * 100);
  }

  confirmBuyCoins(): void {
    const pkg = this.confirming();
    if (!pkg) return;
    this.busy.set(pkg.id);
    this.api.buyCoins(pkg.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.confirming.set(null);
        this.busy.set(null);
        this.showToast(`🪙 ${res.coinsAdded} altın hesabına eklendi!`, false);
        this.loadOrders();
      },
      error: (err) => {
        this.confirming.set(null);
        this.busy.set(null);
        this.showToast(errorMessage(err), true);
      },
    });
  }

  buy(item: ShopItem): void {
    this.run(item, this.api.buy(item.id), `${item.name} satın alındı! Şimdi kuşanabilirsin.`);
  }

  equip(item: ShopItem): void {
    this.run(item, this.api.equip(item.id), `${item.name} kuşanıldı.`);
  }

  unequip(item: ShopItem): void {
    // Only frames and table themes can be taken off (avatars are swapped, emotes are never equipped).
    if (item.type !== 'frame' && item.type !== 'table') return;
    this.run(item, this.api.unequip(item.type), `${item.name} çıkarıldı.`);
  }

  canAfford(item: ShopItem): boolean {
    return (this.auth.user()?.coins ?? 0) >= item.price;
  }

  private run(item: ShopItem, request: Observable<UserProfile>, success: string): void {
    this.busy.set(item.id);
    request.subscribe({
      next: (user) => {
        this.auth.setUser(user);
        this.showToast(success, false);
        this.load();
        this.busy.set(null);
      },
      error: (err) => {
        this.showToast(errorMessage(err), true);
        this.busy.set(null);
      },
    });
  }

  private load(): void {
    this.api.shop().subscribe({
      next: (items) => this.items.set(items),
      error: (err) => this.loadError.set(errorMessage(err)),
    });
  }

  private showToast(text: string, error: boolean): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, error });
    this.toastTimer = setTimeout(() => this.toast.set(null), 2800);
  }
}
