import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Campaign } from '@prisma/client';
import { mkdirSync } from 'fs';
import { join, resolve } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import {
  BANNED,
  LIVE,
  LIVE_SECTIONS,
  LiveCampaign,
  LiveSection,
  LocalText,
  PLATFORMS,
  Platform,
  applySection,
  liveDefaults,
  runningCampaigns,
  setCampaigns,
} from './live-config';

/** Where uploaded images are kept (a Docker volume on the server). */
export const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads'));

function parseText(raw: string | null | undefined): LocalText {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as LocalText) : {};
  } catch {
    return {};
  }
}

export function toLiveCampaign(c: Campaign): LiveCampaign {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind as LiveCampaign['kind'],
    title: parseText(c.title),
    body: parseText(c.body),
    imageUrl: c.imageUrl,
    ctaRoute: c.ctaRoute,
    ctaLabel: parseText(c.ctaLabel),
    startsAt: c.startsAt.getTime(),
    endsAt: c.endsAt.getTime(),
    active: c.active,
    priority: c.priority,
    discountPct: c.discountPct,
    bonusPct: c.bonusPct,
    boostPct: c.boostPct,
    targets: c.targets.split(',').map((t) => t.trim()).filter(Boolean),
  };
}

/**
 * Loads the panel's settings into LIVE at startup and publishes them to the game.
 * `rev` changes with every panel save; clients poll /api/live with the rev they have
 * and only download again when it moved (cheap enough to ask every few minutes).
 */
@Injectable()
export class LiveService implements OnModuleInit {
  private log = new Logger('Live');
  private translations = new Map<string, Record<string, string>>();
  rev = Date.now();

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    mkdirSync(UPLOAD_DIR, { recursive: true });
    const rows = await this.prisma.liveConfig.findMany();
    for (const row of rows) {
      if (!(LIVE_SECTIONS as string[]).includes(row.key)) continue;
      try {
        applySection(row.key as LiveSection, JSON.parse(row.value));
      } catch {
        this.log.warn(`live_config.${row.key} okunamadı, varsayılan kullanılıyor.`);
      }
    }
    await this.reloadCampaigns();
    await this.reloadTranslations();
    await this.reloadBans();
    await this.promoteAdmins();
    this.log.log(`Canlı ayarlar yüklendi (${rows.length} bölüm panelden).`);
  }

  /** ADMIN_USERNAMES=name1,name2 in .env: these accounts get the panel at startup. */
  private async promoteAdmins() {
    const names = (process.env.ADMIN_USERNAMES ?? '').split(',').map((n) => n.trim()).filter(Boolean);
    if (!names.length) return;
    const r = await this.prisma.user.updateMany({ where: { username: { in: names }, role: { not: 'admin' } }, data: { role: 'admin' } });
    if (r.count) this.log.log(`${r.count} hesap yönetici yapıldı (ADMIN_USERNAMES).`);
  }

  bump() {
    this.rev = Math.max(Date.now(), this.rev + 1);
  }

  section(key: LiveSection) {
    return LIVE[key];
  }

  /** Stores and applies one section. Returns the merged value now live. */
  async saveSection(key: LiveSection, value: unknown, adminId: number) {
    applySection(key, value);
    const merged = LIVE[key];
    await this.prisma.liveConfig.upsert({
      where: { key },
      create: { key, value: JSON.stringify(merged), updatedBy: adminId },
      update: { value: JSON.stringify(merged), updatedBy: adminId },
    });
    this.bump();
    return merged;
  }

  /** Back to the code defaults. */
  async resetSection(key: LiveSection) {
    await this.prisma.liveConfig.deleteMany({ where: { key } });
    applySection(key, undefined);
    this.bump();
    return LIVE[key];
  }

  /** Changes with every save and whenever a scheduled campaign starts or ends. */
  currentRev(): string {
    return `${this.rev}.${runningCampaigns().map((c) => c.id).join('-')}`;
  }

  defaults() {
    return liveDefaults();
  }

  async reloadCampaigns() {
    const list = await this.prisma.campaign.findMany({ where: { endsAt: { gt: new Date(Date.now() - 86_400_000) } } });
    setCampaigns(list.map(toLiveCampaign));
    this.bump();
  }

  async reloadTranslations() {
    const rows = await this.prisma.translation.findMany();
    this.translations.clear();
    for (const r of rows) {
      const dict = this.translations.get(r.lang) ?? {};
      dict[r.key] = r.value;
      this.translations.set(r.lang, dict);
    }
    this.bump();
  }

  async reloadBans() {
    const rows = await this.prisma.user.findMany({ where: { bannedAt: { not: null } }, select: { id: true } });
    BANNED.clear();
    for (const r of rows) BANNED.add(r.id);
  }

  translationCount(): Record<string, number> {
    return Object.fromEntries([...this.translations].map(([lang, d]) => [lang, Object.keys(d).length]));
  }

  /** What every client downloads: texts, pictures, switches and running campaigns. */
  bootstrap(lang: string, rawPlatform: string) {
    const platform: Platform = (PLATFORMS as readonly string[]).includes(rawPlatform) ? (rawPlatform as Platform) : 'web';
    const f = LIVE.flags;
    return {
      rev: this.currentRev(),
      flags: {
        maintenance: f.maintenance,
        minVersion: f.minVersion[platform] ?? '0',
        storeUrl: platform === 'web' ? '' : f.storeUrls[platform] ?? '',
        games: f.games,
        modes: f.modes,
        market: f.market,
        registration: f.registration,
      },
      icons: LIVE.icons,
      // numbers that appear inside texts (guide): {passPrice}, {passXp}
      economy: { passPremiumPrice: LIVE.economy.passPremiumPrice, passXpPerTier: LIVE.economy.passXpPerTier },
      languages: LIVE.languages,
      i18n: this.translations.get(lang) ?? {},
      campaigns: runningCampaigns().map((c) => ({
        id: c.id,
        kind: c.kind,
        title: c.title,
        body: c.body,
        imageUrl: c.imageUrl,
        ctaRoute: c.ctaRoute,
        ctaLabel: c.ctaLabel,
        endsAt: c.endsAt,
        discountPct: c.discountPct,
        bonusPct: c.bonusPct,
        boostPct: c.boostPct,
      })),
    };
  }
}
