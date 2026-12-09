import { mediaUrl } from '../../core/live/live.service';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { ActivatedRoute } from '@angular/router';
import { Observable } from 'rxjs';
import {
  ApiService,
  CoinPackage,
  CoinStore,
  GemPackage,
  GoldOffer,
  ItemType,
  PurchaseRecord,
  ShopItem,
  UserProfile,
  errorMessage,
} from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ShortfallService } from '../../core/services/shortfall.service';
import { RARITY_LABEL, formatDateTime } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { TranslatePipe, currentLocale, translate, translateOr } from '../../core/i18n/i18n.service';
import { FriendsService } from '../../core/services/friends.service';
import { faceArt, frameArt } from '../../shared/faces/art';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';

type SortMode = 'rarity' | 'cheap' | 'expensive' | 'name';

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [GameIconComponent, FaceComponent, TableBgComponent, AvatarComponent, TranslatePipe, IconsPipe],
  templateUrl: './market.component.html',
  styleUrl: './market.component.scss',
})
export class MarketComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly friends = inject(FriendsService);
  private shortfall = inject(ShortfallService);

  readonly items = signal<ShopItem[] | null>(null);
  readonly tab = signal<ItemType | 'coins' | 'gems'>('avatar');
  readonly coinStore = signal<CoinStore | null>(null);
  /** Real-money package waiting for confirmation (gold or gems). */
  readonly confirming = signal<CoinPackage | GemPackage | null>(null);
  /** Gold-for-gems offer waiting for confirmation. */
  readonly confirmingGold = signal<GoldOffer | null>(null);
  isGemPack(p: CoinPackage | GemPackage): p is GemPackage {
    return 'gems' in p;
  }
  amount(p: CoinPackage | GemPackage): number {
    return (this.isGemPack(p) ? p.gems : p.coins) + p.bonus;
  }
  readonly orders = signal<PurchaseRecord[]>([]);
  readonly dateTime = formatDateTime;
  /** Small coin pile per package (1 … 4 coins). */
  readonly piles = [[1], [1, 2], [1, 2, 3], [1, 2, 3, 4]];
  readonly busy = signal<string | null>(null);
  readonly toast = signal<{ text: string; error: boolean } | null>(null);
  readonly loadError = signal<string | null>(null);


  // ---- categories, sorting, details
  /** One simple row of categories; each has its own colour. label = i18n key. */
  readonly cats: { id: ItemType | 'gems' | 'coins'; label: string; icon: string; color: string }[] = [
    { id: 'avatar', label: 'market.tab.avatar', icon: 'art/avatars/cosmocat', color: '#a855f7' },
    { id: 'frame', label: 'market.tab.frame', icon: 'art/frames/gold', color: '#22d3ee' },
    { id: 'table', label: 'market.cat.table', icon: 'jigsaw', color: '#22c55e' },
    { id: 'emote', label: 'market.tab.emote', icon: 'art/emotes/laugh', color: '#f97316' },
    { id: 'gems', label: 'market.cat.gems', icon: 'gem', color: '#38bdf8' },
    { id: 'coins', label: 'market.tab.coins', icon: 'coin', color: '#facc15' },
  ];
  readonly cat = computed(() => this.cats.find((c) => c.id === this.tab()) ?? this.cats[0]);
  readonly show = signal<'all' | 'buy' | 'owned'>('all');
  readonly sort = signal<SortMode>('rarity');
  /** label = i18n key. */
  readonly sorts: { id: SortMode; label: string }[] = [
    { id: 'rarity', label: 'market.sort.rarity' },
    { id: 'cheap', label: 'market.sort.cheap' },
    { id: 'expensive', label: 'market.sort.expensive' },
    { id: 'name', label: 'market.sort.name' },
  ];
  /** Item opened in the big preview. */
  readonly detail = signal<ShopItem | null>(null);
  /** Just bought: the "it's yours, use it now?" pop-up. */
  readonly purchased = signal<ShopItem | null>(null);
  /** Item purchase waiting for "Satın Al" (gold or gems), so a stray tap never spends. */
  readonly confirmingItem = signal<{ item: ShopItem; currency: 'coins' | 'gems' } | null>(null);
  /** Gift pop-up: the item, the chosen friend and how it is paid. */
  readonly gifting = signal<{ item: ShopItem; friendId: number | null; currency: 'coins' | 'gems' } | null>(null);
  /** Opened from the friends list ("?hediye=<id>"): that friend is pre-selected. */
  private giftFriend: number | null = null;
  private readonly rarityOrder: ShopItem['rarity'][] = ['legendary', 'epic', 'rare', 'common'];
  /** Drawn icon per rarity (common has none). */
  readonly rarityIcon: Record<ShopItem['rarity'], string> = { legendary: 'crown', epic: 'art/emotes/heart', rare: 'gem', common: '' };

  /** Items of this tab (for the counts). */
  readonly tabItems = computed(() => (this.items() ?? []).filter((i) => i.type === this.tab()));
  count(type: string, owned = false): number {
    return (this.items() ?? []).filter((i) => i.type === type && (!owned || i.owned)).length;
  }
  /** Comparable price: gold, or gems at ~20 gold each. */
  private worth(i: ShopItem): number {
    return i.price > 0 ? i.price : (i.gemPrice ?? 0) * 20;
  }
  readonly visible = computed(() => {
    const show = this.show();
    const list = this.tabItems().filter((i) => show === 'all' || (show === 'owned') === i.owned);
    const byWorth = (x: ShopItem, y: ShopItem) => this.worth(x) - this.worth(y);
    switch (this.sort()) {
      case 'cheap':
        return [...list].sort(byWorth);
      case 'expensive':
        return [...list].sort((x, y) => byWorth(y, x));
      case 'name':
        return [...list].sort((x, y) => this.itemName(x).localeCompare(this.itemName(y), currentLocale()));
      default:
        return [...list].sort((x, y) => this.rarityOrder.indexOf(x.rarity) - this.rarityOrder.indexOf(y.rarity) || byWorth(x, y));
    }
  });
  /** Sorted by rarity: one section per rarity, rarest first. Otherwise one flat list. */
  readonly groups = computed(() => {
    const list = this.visible();
    if (this.sort() !== 'rarity') return [{ rarity: null as ShopItem['rarity'] | null, items: list }];
    return this.rarityOrder.map((r) => ({ rarity: r as ShopItem['rarity'] | null, items: list.filter((i) => i.rarity === r) })).filter((g) => g.items.length);
  });
  /** Picture uploaded in the admin panel. */
  media(url: string | null | undefined): string {
    return mediaUrl(url);
  }

  /** Code-drawn animated avatars/emotes ("svg:") and table themes ("anim:"). */
  isAnimated(i: ShopItem): boolean {
    return i.value.startsWith('svg:') || i.value.startsWith('anim:') || i.value.startsWith('fx:') || !!faceArt(i.value) || !!frameArt(i.value);
  }
  typeName(type: string): string {
    return translate('market.type.' + type);
  }
  /** Server-sent names/descriptions: Turkish from the server, translated by id in other languages. */
  itemName(i: { id: string; name: string }): string {
    return translateOr('item.' + i.id + '.name', i.name);
  }
  itemDesc(i: { id: string; description: string }): string {
    return translateOr('item.' + i.id + '.desc', i.description);
  }
  packName(p: { id: string; name: string }): string {
    return translateOr('pack.' + p.id + '.name', p.name);
  }
  packBadge(p: { id: string; badge?: string }): string {
    return translateOr('pack.' + p.id + '.badge', p.badge ?? '');
  }
  readonly rarity = RARITY_LABEL;
  readonly tableCss = tableCss;
  private toastTimer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    // The "get gems" pop-up may send the player here while the market is already open.
    this.route.queryParamMap.subscribe((q) => {
      const tab = q.get('tab');
      if (tab === 'coins' || tab === 'gems' || tab === 'avatar' || tab === 'frame' || tab === 'table' || tab === 'emote') this.tab.set(tab);
    });
    const to = Number(this.route.snapshot.queryParamMap.get('hediye'));
    if (to > 0) {
      this.giftFriend = to;
      this.showToast(translate('gift.choose'), false);
    }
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
    const gems = this.isGemPack(pkg);
    // One id per order: a retried request credits once (server: purchases.external_id).
    const requestId = crypto.randomUUID();
    const request: Observable<{ user: UserProfile; coinsAdded?: number; gemsAdded?: number }> = gems ? this.api.buyGems(pkg.id, requestId) : this.api.buyCoins(pkg.id, requestId);
    request.subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.confirming.set(null);
        this.busy.set(null);
        this.showToast(gems ? translate('market.gemsAdded', { n: res.gemsAdded ?? 0 }) : translate('market.coinsAdded', { n: res.coinsAdded ?? 0 }), false);
        this.loadOrders();
      },
      error: (err) => {
        this.confirming.set(null);
        this.busy.set(null);
        this.showToast(errorMessage(err), true);
      },
    });
  }

  buy(item: ShopItem, currency: 'coins' | 'gems' = 'coins'): void {
    const price = currency === 'gems' ? (item.gemPrice ?? 0) : item.price;
    const ok = this.shortfall.check({
      currency,
      price,
      altGems: currency === 'coins' ? item.gemPrice : null,
      onAltGems: () => this.buy(item, 'gems'),
      onRetry: () => this.buy(item, currency),
    });
    if (!ok) return;
    this.confirmingItem.set({ item, currency });
  }

  /** Price and what is left after paying, for the confirm pop-up. */
  costOf(c: { item: ShopItem; currency: 'coins' | 'gems' }): { price: number; left: number } {
    const price = c.currency === 'gems' ? (c.item.gemPrice ?? 0) : c.item.price;
    const have = c.currency === 'gems' ? (this.auth.user()?.gems ?? 0) : (this.auth.user()?.coins ?? 0);
    return { price, left: have - price };
  }

  confirmItem(): void {
    const c = this.confirmingItem();
    if (!c) return;
    const { item, currency } = c;
    this.run(item, this.api.buy(item.id, currency, currency === 'gems' ? (item.gemPrice ?? undefined) : item.price), null, () => {
      this.confirmingItem.set(null);
      this.purchased.set(item);
    });
  }

  startGift(item: ShopItem): void {
    this.detail.set(null);
    this.friends.load();
    const currency = item.price > 0 && (this.canAfford(item) || item.gemPrice === null) ? 'coins' : 'gems';
    this.gifting.set({ item, friendId: this.giftFriend, currency });
  }

  friendName(id: number): string {
    return this.friends.list()?.friends.find((f) => f.id === id)?.username ?? '';
  }

  /** "Your friend already has it" (or it is already waiting for them): a pop-up that stays until closed. */
  readonly giftNotice = signal<{ item: ShopItem; name: string; avatar: string; frame: string | null; waiting: boolean } | null>(null);

  sendGift(): void {
    const g = this.gifting();
    if (!g || g.friendId === null) return;
    const cost = g.currency === 'gems' ? (g.item.gemPrice ?? undefined) : g.item.price;
    const friend = this.friends.list()?.friends.find((f) => f.id === g.friendId);
    const name = friend?.username ?? '';
    this.busy.set(g.item.id);
    this.api.gift(g.item.id, g.friendId, g.currency, cost).subscribe({
      next: (user) => {
        this.auth.setUser(user);
        this.showToast(translate('gift.sent', { name }), false);
        this.gifting.set(null);
        this.giftFriend = null;
        this.load();
        this.busy.set(null);
      },
      error: (err) => {
        this.busy.set(null);
        const raw = String(err?.error?.message ?? '');
        const owned = raw.includes('zaten var');
        const waiting = raw.includes('zaten hediye edildi');
        if (owned || waiting) {
          // Nothing was paid. Keep the gift window behind it, so another friend can be picked.
          this.giftNotice.set({ item: g.item, name, avatar: friend?.avatar ?? '😎', frame: friend?.frame ?? null, waiting });
          return;
        }
        this.gifting.set(null);
        this.showToast(errorMessage(err), true);
      },
    });
  }

  /** "Use now" on the purchase pop-up. */
  usePurchased(): void {
    const item = this.purchased();
    this.purchased.set(null);
    if (item && item.type !== 'emote') this.equip(item);
  }

  /** A gold pack the player cannot pay for: the gem shortfall pop-up. */
  pickGold(o: GoldOffer): void {
    if (this.shortfall.check({ currency: 'gems', price: o.gems, onRetry: () => this.pickGold(o) })) this.confirmingGold.set(o);
  }

  confirmGold(): void {
    const offer = this.confirmingGold();
    if (!offer) return;
    this.busy.set(offer.id);
    this.api.exchangeGold(offer.id).subscribe({
      next: (res) => {
        this.auth.setUser(res.user);
        this.confirmingGold.set(null);
        this.busy.set(null);
        this.showToast(translate('market.coinsAdded', { n: res.coinsAdded }), false);
      },
      error: (err) => {
        this.confirmingGold.set(null);
        this.busy.set(null);
        this.showToast(errorMessage(err), true);
      },
    });
  }

  canAffordGems(gems: number | null): boolean {
    return gems !== null && (this.auth.user()?.gems ?? 0) >= gems;
  }

  equip(item: ShopItem): void {
    this.run(item, this.api.equip(item.id), translate('market.equippedToast', { name: this.itemName(item) }));
  }

  unequip(item: ShopItem): void {
    // Only frames and table themes can be taken off (avatars are swapped, emotes are never equipped).
    if (item.type !== 'frame' && item.type !== 'table') return;
    this.run(item, this.api.unequip(item.type), translate('market.unequippedToast', { name: this.itemName(item) }));
  }

  canAfford(item: ShopItem): boolean {
    return (this.auth.user()?.coins ?? 0) >= item.price;
  }

  private run(item: ShopItem, request: Observable<UserProfile>, success: string | null, done?: () => void): void {
    this.busy.set(item.id);
    request.subscribe({
      next: (user) => {
        this.auth.setUser(user);
        if (success) this.showToast(success, false);
        done?.();
        this.load();
        this.busy.set(null);
      },
      error: (err) => {
        this.showToast(errorMessage(err), true);
        this.confirmingItem.set(null);
        this.gifting.set(null);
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
