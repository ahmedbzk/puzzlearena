import { mediaUrl, pickText } from '../../core/live/live.service';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FaceComponent } from '../../shared/faces/face.component';
import { TableBgComponent, tableCss } from '../../shared/table-bg/table-bg.component';
import { ActivatedRoute } from '@angular/router';
import { Observable, concatMap, from, last, tap } from 'rxjs';
import {
  ApiService,
  CoinPackage,
  CoinStore,
  GemPackage,
  GoldOffer,
  ItemType,
  PurchaseRecord,
  ShopBundle,
  ShopItem,
  UserProfile,
  errorMessage,
} from '../../core/api/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ShortfallService } from '../../core/services/shortfall.service';
import { RARITY_LABEL, formatDateTime } from '../../core/tiers';
import { AvatarComponent } from '../../shared/avatar.component';
import { I18nService, TranslatePipe, currentLocale, translate, translateOr } from '../../core/i18n/i18n.service';
import { FriendsService } from '../../core/services/friends.service';
import { faceArt, frameArt } from '../../shared/faces/art';
import { IconsPipe } from '../../shared/icons.pipe';
import { GameIconComponent } from '../../shared/game-icon.component';
import { viewScale } from '../../core/viewport';
import { BundleShowcaseComponent } from './bundle-showcase.component';
import { ConfirmBuyComponent } from '../../shared/modals/confirm-buy.component';

type SortMode = 'rarity' | 'cheap' | 'expensive' | 'name';
type WearType = 'avatar' | 'frame' | 'table' | 'emote';
type Currency = 'coins' | 'gems';
type Tab = ItemType | 'coins' | 'gems' | 'deals';
const TABS: readonly Tab[] = ['avatar', 'frame', 'table', 'emote', 'coins', 'gems', 'deals'];
/** The market tab the player had open last (localStorage). */
const TAB_KEY = 'pa.marketTab';
function readSavedTab(): Tab | null {
  try {
    const t = localStorage.getItem(TAB_KEY) as Tab | null;
    return t && TABS.includes(t) ? t : null;
  } catch {
    return null;
  }
}

@Component({
  selector: 'app-market',
  standalone: true,
  imports: [ConfirmBuyComponent, BundleShowcaseComponent, GameIconComponent, FaceComponent, TableBgComponent, AvatarComponent, TranslatePipe, IconsPipe],
  templateUrl: './market.component.html',
  styleUrls: ['./market.component.scss', './market-deals.scss'],
})
export class MarketComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly friends = inject(FriendsService);
  private shortfall = inject(ShortfallService);

  readonly items = signal<ShopItem[] | null>(null);
  readonly tab = signal<Tab>('avatar');
  private readonly i18n = inject(I18nService);
  /** Bundles on sale (Kampanyalar tab), null while loading. */
  readonly bundles = signal<ShopBundle[] | null>(null);
  /** Bundle opened big (showcase); bought from there with "Satın Al". */
  readonly confirmingBundle = signal<ShopBundle | null>(null);
  /** The bundle's "Satın Al" was pressed: the are-you-sure window is open. */
  readonly askBundle = signal(false);
  /** Ticks every second for the "ends in" countdowns. */
  readonly now = signal(Date.now());
  /** The player (or a link) picked a tab: the market no longer opens on Kampanyalar by itself. */
  private tabChosen = false;
  /** "?paket=<id>" (from the lobby offer): open that bundle once the list arrives. */
  private openBundle: string | null = null;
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
  readonly cats: { id: Tab; label: string; icon: string; color: string }[] = [
    { id: 'deals', label: 'market.cat.deals', icon: 'campaign', color: '#f43f5e' },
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
  /** The sort drop-down list is open. */
  readonly sortOpen = signal(false);
  readonly sortLabel = computed(() => this.sorts.find((o) => o.id === this.sort())?.label ?? 'market.sortBy');

  /** A tap anywhere else (or Esc) closes the sort list. */
  @HostListener('document:click')
  @HostListener('document:keydown.escape')
  closeSort(): void {
    this.sortOpen.set(false);
  }
  /** label = i18n key. */
  readonly sorts: { id: SortMode; label: string }[] = [
    { id: 'rarity', label: 'market.sort.rarity' },
    { id: 'cheap', label: 'market.sort.cheap' },
    { id: 'expensive', label: 'market.sort.expensive' },
    { id: 'name', label: 'market.sort.name' },
  ];
  /** Item opened in the big preview. */
  readonly detail = signal<ShopItem | null>(null);
  /** Just bought (one item or the whole fitting room): the "it's yours, use it now?" pop-up. */
  readonly purchased = signal<ShopItem[] | null>(null);

  // ---- fitting room: the character in the middle wears what is picked in the slider
  readonly slots: { type: WearType; icon: string }[] = [
    { type: 'avatar', icon: 'art/avatars/cosmocat' },
    { type: 'frame', icon: 'art/frames/gold' },
    { type: 'table', icon: 'jigsaw' },
    { type: 'emote', icon: 'art/emotes/laugh' },
  ];
  /** Picked per type; null = what the player uses now (emote: none). */
  readonly preview = signal<Record<WearType, ShopItem | null>>({ avatar: null, frame: null, table: null, emote: null });
  /** Chosen currency per item id (items sold for both gold and gems). */
  private readonly payWith = signal<Record<string, Currency>>({});
  readonly confirmCart = signal(false);

  readonly picked = computed(() => Object.values(this.preview()).filter((i): i is ShopItem => !!i));
  /** The look on the stage: picked items over the equipped ones. */
  readonly look = computed(() => {
    const p = this.preview();
    const u = this.auth.user();
    return {
      avatar: p.avatar?.value ?? u?.avatar ?? '😎',
      frame: p.frame ? p.frame.value : (u?.frame?.value ?? null),
      table: p.table ? p.table.value : (u?.table?.value ?? null),
      emote: p.emote?.value ?? null,
    };
  });
  /** Picked and not owned yet: bought together. */
  readonly cart = computed(() => this.picked().filter((i) => !i.owned));
  /** Picked, owned and not worn yet: put on together. */
  readonly toEquip = computed(() => this.picked().filter((i) => i.owned && !i.equipped && i.type !== 'emote'));
  readonly cartCost = computed(() => {
    let coins = 0;
    let gems = 0;
    for (const i of this.cart()) {
      if (this.currencyOf(i) === 'gems') gems += i.gemPrice ?? 0;
      else coins += i.price;
    }
    return { coins, gems };
  });

  currencyOf(i: ShopItem): Currency {
    const chosen = this.payWith()[i.id];
    if (chosen === 'gems' && i.gemPrice !== null) return 'gems';
    if (chosen === 'coins' && i.price > 0) return 'coins';
    return i.price > 0 ? 'coins' : 'gems';
  }
  priceOf(i: ShopItem): number {
    return this.currencyOf(i) === 'gems' ? (i.gemPrice ?? 0) : i.price;
  }
  /** Items sold for both: tap the price to pay the other way. */
  flipCurrency(i: ShopItem): void {
    if (!(i.price > 0 && i.gemPrice !== null)) return;
    this.payWith.update((m) => ({ ...m, [i.id]: this.currencyOf(i) === 'gems' ? 'coins' : 'gems' }));
  }

  /** A card in the slider: try it on (tap again to take it off). */
  onCard(item: ShopItem): void {
    if (this.dragged) return;
    const type = item.type as WearType;
    this.preview.update((p) => ({ ...p, [type]: p[type]?.id === item.id ? null : item }));
  }
  unpick(type: WearType): void {
    this.preview.update((p) => ({ ...p, [type]: null }));
  }
  resetLook(): void {
    this.preview.set({ avatar: null, frame: null, table: null, emote: null });
  }
  /** After a reload of the shop: the picked items get their new owned/equipped state. */
  private refreshPreview(items: ShopItem[]): void {
    this.preview.update((p) => {
      const next = { ...p };
      for (const k of Object.keys(next) as WearType[]) {
        const cur = next[k];
        if (cur) next[k] = items.find((i) => i.id === cur.id) ?? null;
      }
      return next;
    });
  }

  buyCart(): void {
    const { coins, gems } = this.cartCost();
    if (!this.cart().length) return;
    if (coins && !this.shortfall.check({ currency: 'coins', price: coins, onRetry: () => this.buyCart() })) return;
    if (gems && !this.shortfall.check({ currency: 'gems', price: gems, onRetry: () => this.buyCart() })) return;
    this.confirmCart.set(true);
  }

  /** Buys the fitting room one item after the other; stops at the first error. */
  payCart(): void {
    const list = this.cart();
    if (!list.length || this.busy()) return;
    this.busy.set('cart');
    const bought: ShopItem[] = [];
    from(list)
      .pipe(
        concatMap((i) => {
          const cur = this.currencyOf(i);
          return this.api.buy(i.id, cur, this.priceOf(i)).pipe(tap(() => bought.push(i)));
        }),
        last(),
      )
      .subscribe({
        next: (user) => {
          this.auth.setUser(user);
          this.confirmCart.set(false);
          this.busy.set(null);
          this.purchased.set(bought);
          this.load();
        },
        error: (err) => {
          this.confirmCart.set(false);
          this.busy.set(null);
          this.showToast(errorMessage(err), true);
          if (bought.length) this.purchased.set(bought);
          this.auth.refresh();
          this.load();
        },
      });
  }

  /** Puts on everything picked that is owned. */
  equipPicked(list: ShopItem[] = this.toEquip()): void {
    if (!list.length || this.busy()) return;
    this.busy.set('equip');
    from(list)
      .pipe(
        concatMap((i) => this.api.equip(i.id)),
        last(),
      )
      .subscribe({
        next: (user) => {
          this.auth.setUser(user);
          this.busy.set(null);
          this.showToast(translate('market.try.equipped'), false);
          this.load();
        },
        error: (err) => {
          this.busy.set(null);
          this.showToast(errorMessage(err), true);
          this.load();
        },
      });
  }

  wearable(list: ShopItem[]): ShopItem[] {
    return list.filter((i) => i.type !== 'emote');
  }
  boughtNames(list: ShopItem[]): string {
    return list.map((i) => this.itemName(i)).join(', ');
  }

  // ---- the slider: drag with mouse or finger, wheel, arrows
  private drag: { x: number; left: number; id: number } | null = null;
  private dragged = false;
  dragStart(e: PointerEvent, el: HTMLElement): void {
    if (e.pointerType === 'touch') return; // touch scrolls natively
    this.drag = { x: e.clientX, left: el.scrollLeft, id: e.pointerId };
    this.dragged = false;
  }
  dragMove(e: PointerEvent, el: HTMLElement): void {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x;
    if (!this.dragged && Math.abs(dx) > 6) {
      this.dragged = true;
      el.setPointerCapture(this.drag.id);
      el.classList.add('dragging');
    }
    if (this.dragged) el.scrollLeft = this.drag.left - dx / viewScale();
  }
  dragEnd(_e: PointerEvent, el: HTMLElement): void {
    if (!this.drag) return;
    this.drag = null;
    el.classList.remove('dragging');
    // The click that ends a drag must not pick the card under the pointer.
    setTimeout(() => (this.dragged = false));
  }
  wheel(e: WheelEvent, el: HTMLElement): void {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    el.scrollLeft += e.deltaY;
  }
  slide(el: HTMLElement, dir: 1 | -1): void {
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }
  /** Item purchase waiting for "Satın Al" (gold or gems), so a stray tap never spends. */
  readonly confirmingItem = signal<{ item: ShopItem; currency: 'coins' | 'gems' } | null>(null);
  /** Gift pop-up: the item, the chosen friend and how it is paid. */
  readonly gifting = signal<{ item: ShopItem; friendId: number | null; currency: 'coins' | 'gems' } | null>(null);
  /** Opened from the friends list ("?hediye=<id>"): that friend is pre-selected. */
  private giftFriend: number | null = null;
  private readonly rarityOrder: ShopItem['rarity'][] = ['priceless', 'legendary', 'epic', 'rare', 'common'];
  /** Drawn icon per rarity (common has none). */
  readonly rarityIcon: Record<ShopItem['rarity'], string> = { priceless: 'premium', legendary: 'crown', epic: 'art/emotes/heart', rare: 'gem', common: '' };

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
    // The market opens where the player left it last time (Kampanyalar until they pick a tab).
    const saved = readSavedTab();
    if (saved) {
      this.tab.set(saved);
      this.tabChosen = true;
    }
    // The "get gems" pop-up may send the player here while the market is already open.
    this.route.queryParamMap.subscribe((q) => {
      const tab = q.get('tab');
      if (tab === 'coins' || tab === 'gems' || tab === 'avatar' || tab === 'frame' || tab === 'table' || tab === 'emote' || tab === 'deals') {
        this.tab.set(tab);
        this.tabChosen = true;
      }
    });
    this.openBundle = this.route.snapshot.queryParamMap.get('paket');
    const to = Number(this.route.snapshot.queryParamMap.get('hediye'));
    if (to > 0) {
      this.giftFriend = to;
      this.showToast(translate('gift.choose'), false);
    }
    this.load();
    this.loadBundles();
    const tick = setInterval(() => this.now.set(Date.now()), 1000);
    this.destroyRef.onDestroy(() => clearInterval(tick));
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
      this.purchased.set([item]);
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
    const list = this.wearable(this.purchased() ?? []);
    this.purchased.set(null);
    if (list.length === 1) this.equip(list[0]);
    else if (list.length) this.equipPicked(list);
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

  private readonly destroyRef = inject(DestroyRef);

  pickTab(id: Tab): void {
    this.tabChosen = true;
    this.tab.set(id);
    try {
      localStorage.setItem(TAB_KEY, id);
    } catch {
      /* private mode: just not remembered */
    }
  }

  private loadBundles(): void {
    this.api.bundles().subscribe({
      next: (list) => {
        this.bundles.set(list);
        // Something on sale: the market opens on Kampanyalar.
        if (list.length && !this.tabChosen && this.tab() === 'avatar') this.tab.set('deals');
        // Remembered Kampanyalar but nothing is on sale any more: show avatars instead.
        if (!list.length && this.tab() === 'deals') this.tab.set('avatar');
        const want = this.openBundle && list.find((b) => b.id === this.openBundle);
        this.openBundle = null;
        if (want) {
          this.tab.set('deals');
          this.confirmingBundle.set(want);
        }
      },
      error: () => this.bundles.set([]),
    });
  }

  text(t: Record<string, string> | null | undefined): string {
    return pickText(t, this.i18n.lang());
  }

  /** "2g 4s" / "3s 12dk" / "08:41" until the bundle leaves the market. */
  endsIn(iso: string | null): string {
    if (!iso) return '';
    const left = Math.max(0, Date.parse(iso) - this.now());
    const m = Math.floor(left / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    if (d > 0) return translate('market.deal.leftDays', { d, h });
    if (h > 0) return translate('market.deal.leftHours', { h, m: m % 60 });
    const sec = Math.floor(left / 1000) % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  /** The shop item behind a bundle entry (for the fitting room and the "it's yours" pop-up). */
  private shopItem(id: string): ShopItem | undefined {
    return this.items()?.find((i) => i.id === id);
  }

  /** "Dene": the bundle's items on the character (one per kind). */
  tryBundle(b: ShopBundle): void {
    const next: Record<WearType, ShopItem | null> = { avatar: null, frame: null, table: null, emote: null };
    for (const e of b.items) {
      const item = this.shopItem(e.id);
      if (item && !next[item.type as WearType]) next[item.type as WearType] = item;
    }
    this.preview.set(next);
    this.pickTab(next.avatar ? 'avatar' : next.frame ? 'frame' : next.table ? 'table' : 'emote');
  }

  /** Opens the bundle big. */
  pickBundle(b: ShopBundle): void {
    this.confirmingBundle.set(b);
  }

  /** "Satın Al" in the showcase: the gem shortfall pop-up first if the balance is short. */
  buyShowcase(): void {
    const b = this.confirmingBundle();
    if (!b || !b.price) return;
    if (this.shortfall.check({ currency: 'gems', price: b.price, onRetry: () => this.buyShowcase() })) this.askBundle.set(true);
  }

  tryShowcase(): void {
    const b = this.confirmingBundle();
    this.confirmingBundle.set(null);
    if (b) this.tryBundle(b);
  }

  confirmBundle(): void {
    const b = this.confirmingBundle();
    if (!b || this.busy()) return;
    this.busy.set(b.id);
    this.api.buyBundle(b.id, b.price).subscribe({
      next: (res) => {
        this.askBundle.set(false);
        this.auth.setUser(res.user);
        this.confirmingBundle.set(null);
        this.busy.set(null);
        const got = res.items.map((id) => this.shopItem(id)).filter((i): i is ShopItem => !!i);
        if (got.length) this.purchased.set(got);
        else this.showToast(translate('market.deal.bought'), false);
        this.load();
        this.loadBundles();
      },
      error: (err) => {
        this.askBundle.set(false);
        this.confirmingBundle.set(null);
        this.busy.set(null);
        this.showToast(errorMessage(err), true);
        this.loadBundles();
      },
    });
  }

  private load(): void {
    this.api.shop().subscribe({
      next: (items) => {
        this.items.set(items);
        this.refreshPreview(items);
      },
      error: (err) => this.loadError.set(errorMessage(err)),
    });
  }

  private showToast(text: string, error: boolean): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, error });
    this.toastTimer = setTimeout(() => this.toast.set(null), 2800);
  }
}
