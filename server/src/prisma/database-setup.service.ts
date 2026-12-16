import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CATALOG, EMOJI_AVATAR_MAP, RETIRED_ITEM_IDS, RETIRED_PAID_IDS, defaultAvatar } from '../shop/catalog';
import { retireItems } from '../shop/retire';
import { PrismaService } from './prisma.service';

/**
 * Runs once at startup:
 *  - syncs the market catalogue into `items`,
 *  - (re)creates the readable phpMyAdmin views from prisma/views.sql.
 */
@Injectable()
export class DatabaseSetupService implements OnApplicationBootstrap {
  private log = new Logger('DatabaseSetup');

  constructor(private prisma: PrismaService) {}

  async onApplicationBootstrap() {
    await this.syncCatalog();
    await this.createViews();
  }

  /** Items taken out of the game in code, and players still wearing an old emoji avatar. */
  private async retire() {
    const r = await retireItems(this.prisma, RETIRED_ITEM_IDS, { refund: RETIRED_PAID_IDS });
    if (r.ids.length) this.log.log(`${r.ids.length} ürün oyundan kaldırıldı (${r.owned} sahiplik silindi, ${r.refunded} satın alım iade edildi).`);
    for (const [emoji, art] of Object.entries(EMOJI_AVATAR_MAP)) {
      await this.prisma.user.updateMany({ where: { avatar: emoji }, data: { avatar: art } });
    }
    // Any other emoji left (custom/old values) → the default drawn avatar.
    const fallback = await defaultAvatar(this.prisma);
    const left = await this.prisma.user.updateMany({
      where: { NOT: [{ avatar: { startsWith: 'svg:' } }, { avatar: { startsWith: 'art:' } }, { avatar: { startsWith: 'img' } }] },
      data: { avatar: fallback },
    });
    if (left.count) this.log.log(`${left.count} oyuncunun emoji avatarı çizimli avatara çevrildi.`);
  }

  private async syncCatalog() {
    // Items edited or created in the admin panel (managed = 'admin') belong to the panel:
    // the code catalogue never overwrites or hides them. Deleted ones (managed = 'deleted') never come back.
    const adminIds = new Set(
      (await this.prisma.item.findMany({ where: { managed: { in: ['admin', 'deleted'] } }, select: { id: true } })).map((i) => i.id),
    );
    const fromCode = CATALOG.map((item, i) => ({ item, i })).filter(({ item }) => !adminIds.has(item.id));
    await this.prisma.$transaction(
      fromCode.map(({ item, i }) =>
        this.prisma.item.upsert({
          where: { id: item.id },
          create: { ...item, gemPrice: item.gemPrice ?? null, sortOrder: i },
          update: { ...item, gemPrice: item.gemPrice ?? null, sortOrder: i, active: true },
        }),
      ),
    );
    // Items removed from the catalogue stay in the DB (owners keep them) but leave the market.
    await this.prisma.item.updateMany({
      where: { managed: 'code', id: { notIn: CATALOG.map((c) => c.id) } },
      data: { active: false },
    });
    await this.retire();
    this.log.log(`Market kataloğu senkronize edildi (${fromCode.length} ürün koddan, ${adminIds.size} ürün panelden).`);
  }

  private async createViews() {
    const file = join(process.cwd(), 'prisma', 'views.sql');
    const statements = readFileSync(file, 'utf8')
      .split(/^-- ;;\s*$/m)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const sql of statements) {
      await this.prisma.$executeRawUnsafe(sql.replace(/;\s*$/, ''));
    }
    this.log.log('phpMyAdmin görünümleri hazır: v_mac_ozet, v_oyuncu_ozet, v_lig_ozet, v_satin_alma, v_altin_hareketleri, v_elmas_hareketleri, v_ayarlar, v_gunun_oyunu');
  }
}
