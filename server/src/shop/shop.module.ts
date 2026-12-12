import { Throttle } from '@nestjs/throttler';
import { LIMIT } from '../common/throttle';
import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { randomUUID } from 'crypto';
import { AuthGuard, AuthUser, CurrentUser, OptionalAuthGuard } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { UsersService } from '../users/users.service';
import { blockedBetween } from '../community/social-rules';
import { Item } from '@prisma/client';
import { SEASON_ONLY_IDS, isFreeItem } from './catalog';
import { BundleDef, bundleOnSale, bundlePrice, gemWorth } from './bundles';
import { LIVE, PackageDef, discounted, itemDiscountPct, packageBonusPct } from '../live/live-config';

/** A real-money package as the client sees it: extra currency from a running campaign included. */
function packageView(p: PackageDef) {
  const campaignPct = packageBonusPct(p.id);
  const campaignBonus = Math.round(((p.amount + p.bonus) * campaignPct) / 100);
  return { id: p.id, name: p.name, bonus: p.bonus + campaignBonus, campaignPct, priceCents: p.priceCents, badge: p.badge, image: p.image || null };
}

const findPackage = (list: PackageDef[], id: string) => list.find((p) => p.id === id && p.active);

function marketOpen(): void {
  if (!LIVE.flags.market) throw new ServiceUnavailableException('Market şu an kapalı.');
}

/**
 * Real-money coin purchases.
 *
 * Every purchase is stored as an order in `purchases`. Locally (ALLOW_DEV_PURCHASES=true)
 * orders complete immediately with provider "dev" and no money is taken. In the Steam
 * build this is replaced by Steam microtransactions: the server calls InitTxn, the player
 * approves in the Steam overlay, then the server calls FinalizeTxn and only then credits coins.
 */
@Injectable()
export class CoinStoreService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  packages() {
    return {
      devPurchases: process.env.ALLOW_DEV_PURCHASES === 'true',
      currency: 'USD',
      packages: LIVE.store.coinPackages.filter((p) => p.active).map((p) => ({ ...packageView(p), coins: p.amount })),
      gemPackages: LIVE.store.gemPackages.filter((p) => p.active).map((p) => ({ ...packageView(p), gems: p.amount })),
      goldOffers: LIVE.store.goldOffers.filter((o) => o.active).map((o) => ({ id: o.id, name: o.name, coins: o.coins, gems: o.gems, badge: o.badge, image: o.image || null })),
    };
  }

  /**
   * The same request sent twice (double tap, network retry) credits once: the client's
   * request id is the order's externalId, unique per provider. Returns the earlier order.
   */
  private async earlierOrder(userId: number, requestId: string | undefined) {
    if (!requestId) return null;
    const p = await this.prisma.purchase.findFirst({ where: { provider: 'dev', externalId: requestId } });
    if (p && p.userId !== userId) throw new BadRequestException('Geçersiz istek.');
    return p;
  }

  /**
   * After a failed insert with a request id: a unique violation or a deadlock (P2034) means
   * the twin request is creating the same order. Wait briefly for it to commit and return it.
   */
  private async concurrentOrder(e: unknown, userId: number, requestId: string) {
    const code = (e as { code?: string })?.code;
    if (!isUniqueViolation(e) && code !== 'P2034') return null;
    for (let i = 0; i < 10; i++) {
      const p = await this.earlierOrder(userId, requestId);
      if (p) return p;
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  }

  /** Real-money gem package (premium currency). Same order flow as coins. */
  async purchaseGems(userId: number, packageId: string, requestId?: string) {
    marketOpen();
    const pkg = findPackage(LIVE.store.gemPackages, packageId);
    if (!pkg) throw new NotFoundException('Paket bulunamadı.');
    if (process.env.ALLOW_DEV_PURCHASES !== 'true') {
      throw new ServiceUnavailableException('Elmas satın alma Steam sürümünde Steam cüzdanı ile yapılacak.');
    }
    const before = await this.earlierOrder(userId, requestId);
    if (before) return { orderId: before.id, gemsAdded: before.gems, user: await this.users.publicProfile(userId) };
    const gems = pkg.amount + packageView(pkg).bonus;
    let order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        const created = await tx.purchase.create({
          data: {
            id: randomUUID(),
            userId,
            packageId: pkg.id,
            coins: 0,
            gems,
            priceCents: pkg.priceCents,
            currency: 'USD',
            provider: 'dev',
            externalId: requestId ?? null,
            status: 'completed',
            completedAt: new Date(),
          },
        });
        await applyGems(tx, userId, gems, 'gem_purchase', created.id, `${pkg.name} (${(pkg.priceCents / 100).toFixed(2)} USD)`);
        return created;
      });
    } catch (e) {
      // The same request id arrived twice at once: the other request created the order.
      const earlier = requestId ? await this.concurrentOrder(e, userId, requestId) : null;
      if (!earlier) throw e;
      return { orderId: earlier.id, gemsAdded: earlier.gems, user: await this.users.publicProfile(userId) };
    }
    return { orderId: order.id, gemsAdded: gems, user: await this.users.publicProfile(userId) };
  }

  /** Gold bought with gems (in-game exchange): both ledgers get a row with the same reference. */
  async exchangeGold(userId: number, offerId: string) {
    marketOpen();
    const offer = LIVE.store.goldOffers.find((o) => o.id === offerId && o.active);
    if (!offer) throw new NotFoundException('Teklif bulunamadı.');
    const ref = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await applyGems(tx, userId, -offer.gems, 'gold_exchange', ref, `${offer.name}: ${offer.coins} altın`);
      await applyCoins(tx, userId, offer.coins, 'gem_exchange', ref, `${offer.name}: ${offer.gems} elmas ile`);
    });
    return { coinsAdded: offer.coins, user: await this.users.publicProfile(userId) };
  }

  async purchase(userId: number, packageId: string, requestId?: string) {
    if (requestId !== undefined && !/^[A-Za-z0-9-]{8,64}$/.test(requestId)) throw new BadRequestException('Geçersiz istek.');
    if (packageId.startsWith('gems-')) return this.purchaseGems(userId, packageId, requestId);
    marketOpen();
    const pkg = findPackage(LIVE.store.coinPackages, packageId);
    if (!pkg) throw new NotFoundException('Paket bulunamadı.');
    if (process.env.ALLOW_DEV_PURCHASES !== 'true') {
      throw new ServiceUnavailableException('Altın satın alma Steam sürümünde Steam cüzdanı ile yapılacak.');
    }
    const before = await this.earlierOrder(userId, requestId);
    if (before) return { orderId: before.id, coinsAdded: before.coins, user: await this.users.publicProfile(userId) };
    const coins = pkg.amount + packageView(pkg).bonus;
    let order;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        const created = await tx.purchase.create({
          data: {
            id: randomUUID(),
            userId,
            packageId: pkg.id,
            coins,
            priceCents: pkg.priceCents,
            currency: 'USD',
            provider: 'dev',
            externalId: requestId ?? null,
            status: 'completed',
            completedAt: new Date(),
          },
        });
        await applyCoins(tx, userId, coins, 'coin_purchase', created.id, `${pkg.name} (${(pkg.priceCents / 100).toFixed(2)} USD)`);
        return created;
      });
    } catch (e) {
      // The same request id arrived twice at once: the other request created the order.
      const earlier = requestId ? await this.concurrentOrder(e, userId, requestId) : null;
      if (!earlier) throw e;
      return { orderId: earlier.id, coinsAdded: earlier.coins, user: await this.users.publicProfile(userId) };
    }
    return { orderId: order.id, coinsAdded: coins, user: await this.users.publicProfile(userId) };
  }

  history(userId: number) {
    return this.prisma.purchase.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, packageId: true, coins: true, gems: true, priceCents: true, currency: true, provider: true, status: true, createdAt: true },
    });
  }
}

@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private users: UsersService,
  ) {}

  /** Catalogue with ownership/equipped flags for the signed-in player. */
  async list(userId?: number) {
    const [items, user, owned] = await Promise.all([
      this.prisma.item.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
      userId ? this.prisma.user.findUnique({ where: { id: userId } }) : null,
      userId ? this.prisma.userItem.findMany({ where: { userId }, select: { itemId: true } }) : [],
    ]);
    const ownedIds = new Set(owned.map((o) => o.itemId));
    // Season-pass items are never for sale: only their owners see them (to equip them).
    const visible = items.filter((i) => !SEASON_ONLY_IDS.has(i.id) || ownedIds.has(i.id));
    return visible.map((i) => {
      const sale = itemDiscountPct(i.id, i.type);
      return {
      id: i.id,
      type: i.type,
      name: i.name,
      description: i.description,
      price: discounted(i.price, sale),
      gemPrice: i.gemPrice === null ? null : discounted(i.gemPrice, sale),
      /** Running campaign discount (percent) and the prices before it. */
      salePct: sale,
      basePrice: i.price,
      baseGemPrice: i.gemPrice,
      /** Gem-only (premium) item. */
      premium: i.price === 0 && i.gemPrice !== null,
      value: i.value,
      rarity: i.rarity,
      seasonOnly: SEASON_ONLY_IDS.has(i.id),
      owned: isFreeItem(i) || ownedIds.has(i.id),
      equipped:
        !!user &&
        i.type !== 'emote' &&
        ((i.type === 'avatar' && user.avatar === i.value) ||
          (i.type === 'frame' && user.frameItemId === i.id) ||
          (i.type === 'table' && user.tableItemId === i.id)),
      };
    });
  }

  /** Buy with gold (default) or gems; an item may allow one or both. */
  async buy(userId: number, itemId: string, rawCurrency?: string, expectedCost?: number) {
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item || !item.active) throw new NotFoundException('Ürün bulunamadı.');
    if (isFreeItem(item)) throw new BadRequestException('Bu ürün zaten ücretsiz.');
    const currency = rawCurrency === 'gems' ? 'gems' : 'coins';
    if (currency === 'coins' && item.price === 0) throw new BadRequestException('Bu ürün sadece elmasla alınır.');
    if (currency === 'gems' && item.gemPrice === null) throw new BadRequestException('Bu ürün elmasla alınamaz.');
    marketOpen();
    const sale = itemDiscountPct(item.id, item.type);
    const cost = discounted(currency === 'gems' ? item.gemPrice! : item.price, sale);
    if (SEASON_ONLY_IDS.has(item.id)) throw new BadRequestException('Bu ürün satılmaz; sadece sezon biletinden kazanılır.');
    // The price the player saw: a campaign that started or ended meanwhile must not change the charge silently.
    if (typeof expectedCost === 'number' && expectedCost !== cost) throw new ConflictException('Fiyat değişti. Marketi yenileyip tekrar dene.');

    const owned = 'Bu ürün zaten sende.';
    // A friend's gift of this item still in your mail: take that instead of paying.
    const giftWaiting = await this.prisma.inboxMessage.findFirst({
      where: { userId, itemId, kind: 'gift', states: { none: { userId, claimedAt: { not: null } } } },
      select: { id: true },
    });
    if (giftWaiting) throw new BadRequestException('Bu ürün posta kutunda hediye olarak bekliyor. Önce onu al.');
    try {
      await this.prisma.$transaction(async (tx) => {
        const already = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId } } });
        if (already) throw new BadRequestException(owned);
        // applyCoins refuses to go below zero, even with parallel requests.
        // The ledgers refuse to go below zero, even with parallel requests.
        if (currency === 'gems') await applyGems(tx, userId, -cost, 'item_purchase', item.id, `${item.name} satın alındı`);
        else await applyCoins(tx, userId, -cost, 'item_purchase', item.id, `${item.name} satın alındı`);
        await tx.userItem.create({ data: { userId, itemId, pricePaid: cost, currency } });
      });
    } catch (e) {
      // A parallel purchase of the same item: the unique index rolls this one back (coins included).
      if (isUniqueViolation(e)) throw new BadRequestException(owned);
      throw e;
    }
    return this.users.publicProfile(userId);
  }

  /**
   * Buy an item for a friend: paid from the sender's balance, delivered to the friend's
   * Posta kutusu (taken with "Al"). Market items only, never currency (multi-account abuse).
   */
  async gift(userId: number, itemId: string, rawFriend: unknown, rawCurrency?: string, expectedCost?: number) {
    const friendId = Number(rawFriend);
    if (!Number.isInteger(friendId) || friendId === userId) throw new BadRequestException('Geçersiz oyuncu.');
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item || !item.active) throw new NotFoundException('Ürün bulunamadı.');
    if (isFreeItem(item)) throw new BadRequestException('Bu ürün zaten ücretsiz.');
    if (SEASON_ONLY_IDS.has(item.id)) throw new BadRequestException('Bu ürün satılmaz; sadece sezon biletinden kazanılır.');
    const currency = rawCurrency === 'gems' ? 'gems' : 'coins';
    if (currency === 'coins' && item.price === 0) throw new BadRequestException('Bu ürün sadece elmasla alınır.');
    if (currency === 'gems' && item.gemPrice === null) throw new BadRequestException('Bu ürün elmasla alınamaz.');
    marketOpen();
    const cost = discounted(currency === 'gems' ? item.gemPrice! : item.price, itemDiscountPct(item.id, item.type));
    if (typeof expectedCost === 'number' && expectedCost !== cost) throw new ConflictException('Fiyat değişti. Marketi yenileyip tekrar dene.');

    const friendship = await this.prisma.friendship.findFirst({
      where: { status: 'accepted', OR: [{ userId, friendId }, { userId: friendId, friendId: userId }] },
      select: { id: true },
    });
    if (!friendship) throw new BadRequestException('Sadece arkadaşlarına hediye gönderebilirsin.');
    if (await blockedBetween(this.prisma, userId, friendId)) throw new BadRequestException('Bu oyuncuya hediye gönderemezsin.');
    if (await this.prisma.userItem.findUnique({ where: { userId_itemId: { userId: friendId, itemId } } })) {
      throw new BadRequestException('Arkadaşında bu ürün zaten var.');
    }
    // An older gift of the same item still waiting in their mail (gifts used to go there).
    const waiting = await this.prisma.inboxMessage.findFirst({
      where: { userId: friendId, itemId, kind: 'gift', states: { none: { userId: friendId, claimedAt: { not: null } } } },
      select: { id: true },
    });
    if (waiting) throw new BadRequestException('Bu ürün ona zaten hediye edildi, posta kutusunda bekliyor.');
    const since = new Date(Date.now() - 24 * 3600_000);
    const sentToday = await this.prisma.notification.count({ where: { kind: 'gift', sentBy: String(userId), createdAt: { gt: since } } });
    if (sentToday >= 10) throw new BadRequestException('Bugün en fazla 10 hediye gönderebilirsin.');

    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } });
    await this.prisma.$transaction(async (tx) => {
      const note = `${item.name} hediye edildi (#${friendId})`;
      if (currency === 'gems') await applyGems(tx, userId, -cost, 'gift', item.id, note);
      else await applyCoins(tx, userId, -cost, 'gift', item.id, note);
      // Player gifts go straight into the friend's items, with a bell notification
      // (the Duyurular box is only for the team's announcements).
      await tx.userItem.create({ data: { userId: friendId, itemId: item.id, pricePaid: 0 } });
      await tx.notification.create({
        data: {
          userId: friendId,
          kind: 'gift',
          title: JSON.stringify({ tr: `🎁 ${me.username} sana hediye gönderdi!`, en: `🎁 ${me.username} sent you a gift!` }),
          body: JSON.stringify({ tr: `${item.name} artık senin. Markette "Sende olanlar" bölümünden kullanabilirsin.`, en: `${item.name} is yours now. Use it from "Owned" in the shop.` }),
          route: '/market',
          // sender id (daily limit); the name is in the title
          sentBy: String(userId),
        },
      });
    });
    return this.users.publicProfile(userId);
  }

  /** Item ids the player owns, plus older gifts of theirs still waiting in the mail (taken from there). */
  private async ownedSet(userId: number | undefined, itemIds: string[]): Promise<Set<string>> {
    if (!userId || !itemIds.length) return new Set();
    const [owned, waiting] = await Promise.all([
      this.prisma.userItem.findMany({ where: { userId, itemId: { in: itemIds } }, select: { itemId: true } }),
      this.prisma.inboxMessage.findMany({
        where: { userId, itemId: { in: itemIds }, kind: 'gift', states: { none: { userId, claimedAt: { not: null } } } },
        select: { itemId: true },
      }),
    ]);
    return new Set([...owned.map((o) => o.itemId), ...waiting.map((w) => w.itemId!).filter(Boolean)]);
  }

  /** One bundle as the player sees it: its items, full value, the price for them (owned items off). */
  private async quote(b: BundleDef, userId: number | undefined, items?: Map<string, Item>) {
    const map = items ?? new Map((await this.prisma.item.findMany({ where: { id: { in: b.itemIds } } })).map((i) => [i.id, i]));
    const list = b.itemIds.map((id) => map.get(id)).filter((i): i is Item => !!i && i.active);
    const owned = await this.ownedSet(userId, list.map((i) => i.id));
    const worth = list.reduce((s, i) => s + gemWorth(i), 0);
    const missing = list.filter((i) => !owned.has(i.id));
    const worthMissing = missing.reduce((s, i) => s + gemWorth(i), 0);
    return {
      id: b.id,
      name: b.name,
      description: b.description,
      badge: b.badge ?? null,
      image: b.image || null,
      endsAt: b.endsAt || null,
      /** Full gem price and the items' value bought one by one. */
      gems: b.gems,
      worth,
      savePct: worth > b.gems ? Math.round((1 - b.gems / worth) * 100) : 0,
      /** What this player pays now: items they own come off. 0 = they own everything. */
      price: bundlePrice(b.gems, worth, worthMissing),
      ownedCount: list.length - missing.length,
      items: list.map((i) => ({ id: i.id, type: i.type, name: i.name, value: i.value, rarity: i.rarity, gems: gemWorth(i), owned: owned.has(i.id) })),
      missing,
    };
  }

  /** Bundles on sale now (market "Kampanyalar"). */
  async bundles(userId?: number) {
    const live = LIVE.store.bundles.filter((b) => bundleOnSale(b));
    const ids = [...new Set(live.flatMap((b) => b.itemIds))];
    const items = new Map((await this.prisma.item.findMany({ where: { id: { in: ids } } })).map((i) => [i.id, i]));
    const out = [];
    for (const b of live) {
      const { missing, ...q } = await this.quote(b, userId, items);
      if (q.items.length >= 2) out.push(q);
    }
    return out;
  }

  /** Buys a bundle with gems: every item not owned yet, in one transaction. */
  async buyBundle(userId: number, bundleId: string, expectedCost?: number) {
    marketOpen();
    const b = LIVE.store.bundles.find((x) => x.id === bundleId);
    if (!b || !bundleOnSale(b)) throw new NotFoundException('Bu kampanya şu an satışta değil.');
    const q = await this.quote(b, userId);
    if (q.items.length < 2) throw new NotFoundException('Bu kampanya şu an satışta değil.');
    if (!q.missing.length) throw new BadRequestException('Bu paketteki her şey zaten sende.');
    if (typeof expectedCost === 'number' && expectedCost !== q.price) throw new ConflictException('Fiyat değişti. Marketi yenileyip tekrar dene.');
    const name = b.name.tr ?? Object.values(b.name)[0] ?? b.id;
    // Each item records its share of the price (sales statistics); the last one takes the rounding.
    const worthMissing = q.missing.reduce((s, i) => s + gemWorth(i), 0);
    let left = q.price;
    const shares = q.missing.map((i, n) => {
      const share = n === q.missing.length - 1 ? left : Math.round((q.price * gemWorth(i)) / worthMissing);
      left -= share;
      return { item: i, share: Math.max(0, share) };
    });
    try {
      await this.prisma.$transaction(async (tx) => {
        await applyGems(tx, userId, -q.price, 'bundle_purchase', b.id, `${name} paketi (${q.missing.length} ürün)`);
        for (const { item, share } of shares) {
          await tx.userItem.create({ data: { userId, itemId: item.id, pricePaid: share, currency: 'gems' } });
        }
      });
    } catch (e) {
      // A parallel purchase of one of the items: everything rolls back, gems included.
      if (isUniqueViolation(e)) throw new ConflictException('Paketteki bir ürün az önce senin oldu. Marketi yenileyip tekrar dene.');
      throw e;
    }
    return { items: q.missing.map((i) => i.id), user: await this.users.publicProfile(userId) };
  }

  async equip(userId: number, itemId: string) {
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Ürün bulunamadı.');
    if (item.type === 'emote') {
      throw new BadRequestException('İfadeler kuşanılmaz; sahip olduğun tüm ifadeleri maçta kullanabilirsin.');
    }
    if (!isFreeItem(item)) {
      const owned = await this.prisma.userItem.findUnique({ where: { userId_itemId: { userId, itemId } } });
      if (!owned) throw new BadRequestException('Önce bu ürünü satın almalısın.');
    }
    const data =
      item.type === 'avatar' ? { avatar: item.value } : item.type === 'frame' ? { frameItemId: item.id } : { tableItemId: item.id };
    await this.prisma.user.update({ where: { id: userId }, data });
    return this.users.publicProfile(userId);
  }

  async unequip(userId: number, type: string) {
    if (type !== 'frame' && type !== 'table') throw new BadRequestException('Sadece çerçeve ve masa çıkarılabilir.');
    await this.prisma.user.update({
      where: { id: userId },
      data: type === 'frame' ? { frameItemId: null } : { tableItemId: null },
    });
    return this.users.publicProfile(userId);
  }
}

@Controller('shop')
export class ShopController {
  constructor(
    private shop: ShopService,
    private coinStore: CoinStoreService,
  ) {}

  @Get('coins')
  @UseGuards(AuthGuard)
  coinPackages() {
    return this.coinStore.packages();
  }

  @Throttle(LIMIT.spend)
  @Post('coins/:id/purchase')
  @UseGuards(AuthGuard)
  purchaseCoins(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { requestId?: string }) {
    return this.coinStore.purchase(user.id, id, body?.requestId);
  }

  @Throttle(LIMIT.spend)
  @Post('gold/:id/exchange')
  @UseGuards(AuthGuard)
  exchangeGold(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.coinStore.exchangeGold(user.id, id);
  }

  @Get('purchases')
  @UseGuards(AuthGuard)
  purchases(@CurrentUser() user: AuthUser) {
    return this.coinStore.history(user.id);
  }

  @Get('bundles')
  @UseGuards(OptionalAuthGuard)
  bundles(@CurrentUser() user?: AuthUser) {
    return this.shop.bundles(user?.id);
  }

  @Throttle(LIMIT.spend)
  @Post('bundles/:id/buy')
  @UseGuards(AuthGuard)
  buyBundle(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { expectedCost?: number }) {
    return this.shop.buyBundle(user.id, id, body?.expectedCost);
  }

  @Get()
  @UseGuards(OptionalAuthGuard)
  list(@CurrentUser() user?: AuthUser) {
    return this.shop.list(user?.id);
  }

  @Throttle(LIMIT.spend)
  @Post(':id/gift')
  @UseGuards(AuthGuard)
  gift(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { friendId?: number; currency?: string; expectedCost?: number }) {
    return this.shop.gift(user.id, id, body?.friendId, body?.currency, body?.expectedCost);
  }

  @Throttle(LIMIT.spend)
  @Post(':id/buy')
  @UseGuards(AuthGuard)
  buy(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { currency?: string; expectedCost?: number }) {
    return this.shop.buy(user.id, id, body?.currency, body?.expectedCost);
  }

  @Post(':id/equip')
  @UseGuards(AuthGuard)
  equip(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shop.equip(user.id, id);
  }

  @Post('unequip/:type')
  @UseGuards(AuthGuard)
  unequip(@CurrentUser() user: AuthUser, @Param('type') type: string) {
    return this.shop.unequip(user.id, type);
  }
}

@Module({ controllers: [ShopController], providers: [ShopService, CoinStoreService] })
export class ShopModule {}
