import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CATALOG } from '../shop/catalog';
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

  private async syncCatalog() {
    await this.prisma.$transaction(
      CATALOG.map((item, i) =>
        this.prisma.item.upsert({
          where: { id: item.id },
          create: { ...item, gemPrice: item.gemPrice ?? null, sortOrder: i },
          update: { ...item, gemPrice: item.gemPrice ?? null, sortOrder: i, active: true },
        }),
      ),
    );
    // Items removed from the catalogue stay in the DB (owners keep them) but leave the market.
    await this.prisma.item.updateMany({
      where: { id: { notIn: CATALOG.map((c) => c.id) } },
      data: { active: false },
    });
    this.log.log(`Market kataloğu senkronize edildi (${CATALOG.length} ürün).`);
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
