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
import { ServiceUnavailableException } from '@nestjs/common';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { randomUUID } from 'crypto';
import { AuthGuard, AuthUser, CurrentUser, OptionalAuthGuard } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { UsersService } from '../users/users.service';
import { SEASON_ONLY_IDS, isFreeItem } from './catalog';
import { COIN_PACKAGES, GEM_PACKAGES, GOLD_OFFERS } from './coin-packages';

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
      packages: COIN_PACKAGES,
      gemPackages: GEM_PACKAGES,
      goldOffers: GOLD_OFFERS,
    };
  }

  /** Real-money gem package (premium currency). Same order flow as coins. */
  async purchaseGems(userId: number, packageId: string) {
    const pkg = GEM_PACKAGES.find((p) => p.id === packageId);
    if (!pkg) throw new NotFoundException('Paket bulunamadı.');
    if (process.env.ALLOW_DEV_PURCHASES !== 'true') {
      throw new ServiceUnavailableException('Elmas satın alma Steam sürümünde Steam cüzdanı ile yapılacak.');
    }
    const gems = pkg.gems + pkg.bonus;
    const order = await this.prisma.$transaction(async (tx) => {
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
          status: 'completed',
          completedAt: new Date(),
        },
      });
      await applyGems(tx, userId, gems, 'gem_purchase', created.id, `${pkg.name} (${(pkg.priceCents / 100).toFixed(2)} USD)`);
      return created;
    });
    return { orderId: order.id, gemsAdded: gems, user: await this.users.publicProfile(userId) };
  }

  /** Gold bought with gems (in-game exchange): both ledgers get a row with the same reference. */
  async exchangeGold(userId: number, offerId: string) {
    const offer = GOLD_OFFERS.find((o) => o.id === offerId);
    if (!offer) throw new NotFoundException('Teklif bulunamadı.');
    const ref = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      await applyGems(tx, userId, -offer.gems, 'gold_exchange', ref, `${offer.name}: ${offer.coins} altın`);
      await applyCoins(tx, userId, offer.coins, 'gem_exchange', ref, `${offer.name}: ${offer.gems} elmas ile`);
    });
    return { coinsAdded: offer.coins, user: await this.users.publicProfile(userId) };
  }

  async purchase(userId: number, packageId: string) {
    if (packageId.startsWith('gems-')) return this.purchaseGems(userId, packageId);
    const pkg = COIN_PACKAGES.find((p) => p.id === packageId);
    if (!pkg) throw new NotFoundException('Paket bulunamadı.');
    if (process.env.ALLOW_DEV_PURCHASES !== 'true') {
      throw new ServiceUnavailableException('Altın satın alma Steam sürümünde Steam cüzdanı ile yapılacak.');
    }
    const coins = pkg.coins + pkg.bonus;
    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.purchase.create({
        data: {
          id: randomUUID(),
          userId,
          packageId: pkg.id,
          coins,
          priceCents: pkg.priceCents,
          currency: 'USD',
          provider: 'dev',
          status: 'completed',
          completedAt: new Date(),
        },
      });
      await applyCoins(tx, userId, coins, 'coin_purchase', created.id, `${pkg.name} (${(pkg.priceCents / 100).toFixed(2)} USD)`);
      return created;
    });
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
    return visible.map((i) => ({
      id: i.id,
      type: i.type,
      name: i.name,
      description: i.description,
      price: i.price,
      gemPrice: i.gemPrice,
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
    }));
  }

  /** Buy with gold (default) or gems; an item may allow one or both. */
  async buy(userId: number, itemId: string, rawCurrency?: string) {
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item || !item.active) throw new NotFoundException('Ürün bulunamadı.');
    if (isFreeItem(item)) throw new BadRequestException('Bu ürün zaten ücretsiz.');
    const currency = rawCurrency === 'gems' ? 'gems' : 'coins';
    if (currency === 'coins' && item.price === 0) throw new BadRequestException('Bu ürün sadece elmasla alınır.');
    if (currency === 'gems' && item.gemPrice === null) throw new BadRequestException('Bu ürün elmasla alınamaz.');
    const cost = currency === 'gems' ? item.gemPrice! : item.price;
    if (SEASON_ONLY_IDS.has(item.id)) throw new BadRequestException('Bu ürün satılmaz; sadece sezon biletinden kazanılır.');

    const owned = 'Bu ürün zaten sende.';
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

  @Post('coins/:id/purchase')
  @UseGuards(AuthGuard)
  purchaseCoins(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.coinStore.purchase(user.id, id);
  }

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

  @Get()
  @UseGuards(OptionalAuthGuard)
  list(@CurrentUser() user?: AuthUser) {
    return this.shop.list(user?.id);
  }

  @Post(':id/buy')
  @UseGuards(AuthGuard)
  buy(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { currency?: string }) {
    return this.shop.buy(user.id, id, body?.currency);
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
