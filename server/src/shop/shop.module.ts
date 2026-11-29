import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthGuard, AuthUser, CurrentUser, OptionalAuthGuard } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { UsersService } from '../users/users.service';
import { COIN_PACKAGES } from './coin-packages';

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
    };
  }

  async purchase(userId: number, packageId: string) {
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
      select: { id: true, packageId: true, coins: true, priceCents: true, currency: true, provider: true, status: true, createdAt: true },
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
    return items.map((i) => ({
      id: i.id,
      type: i.type,
      name: i.name,
      description: i.description,
      price: i.price,
      value: i.value,
      rarity: i.rarity,
      owned: i.price === 0 || ownedIds.has(i.id),
      equipped:
        !!user &&
        i.type !== 'emote' &&
        ((i.type === 'avatar' && user.avatar === i.value) ||
          (i.type === 'frame' && user.frameItemId === i.id) ||
          (i.type === 'table' && user.tableItemId === i.id)),
    }));
  }

  async buy(userId: number, itemId: string) {
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item || !item.active) throw new NotFoundException('Ürün bulunamadı.');
    if (item.price === 0) throw new BadRequestException('Bu ürün zaten ücretsiz.');

    await this.prisma.$transaction(async (tx) => {
      const already = await tx.userItem.findUnique({ where: { userId_itemId: { userId, itemId } } });
      if (already) throw new BadRequestException('Bu ürün zaten sende.');
      // applyCoins refuses to go below zero, even with parallel requests.
      await applyCoins(tx, userId, -item.price, 'item_purchase', item.id, `${item.name} satın alındı`);
      await tx.userItem.create({ data: { userId, itemId, pricePaid: item.price } });
    });
    return this.users.publicProfile(userId);
  }

  async equip(userId: number, itemId: string) {
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Ürün bulunamadı.');
    if (item.type === 'emote') {
      throw new BadRequestException('İfadeler kuşanılmaz; sahip olduğun tüm ifadeleri maçta kullanabilirsin.');
    }
    if (item.price > 0) {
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
  buy(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.shop.buy(user.id, id);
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
