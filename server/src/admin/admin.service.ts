import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { unlinkSync, writeFileSync } from 'fs';
import { join } from 'path';
import { LIVE_SECTIONS, LiveSection, LocalText, NOTE_KEEP_CHOICES, NoteKeep } from '../live/live-config';
import { SEASON_ONLY_IDS, isFreeItem } from '../shop/catalog';
import { retireItems } from '../shop/retire';
import { LiveService, UPLOAD_DIR } from '../live/live.service';
import { PrismaService } from '../prisma/prisma.service';
import { applyCoins } from '../users/coin-ledger';
import { settleEnergy } from '../users/energy';
import { applyGems } from '../users/gem-ledger';
import { levelInfo } from '../users/progression';
import { AdminUser } from './admin.guard';
import { assertCanManage, isOwnerName } from './owner';

const ITEM_TYPES = ['avatar', 'frame', 'table', 'emote'];
const RARITIES = ['common', 'rare', 'epic', 'legendary', 'priceless'];
const CAMPAIGN_KINDS = ['banner', 'popup', 'sale', 'boost'];
const ROLES = ['player', 'admin'];

const int = (v: unknown, name: string, min = -Infinity, max = Infinity): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new BadRequestException(`${name} geçersiz.`);
  return n;
};
const str = (v: unknown, name: string, max: number, required = true): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new BadRequestException(`${name} boş olamaz.`);
  if (s.length > max) throw new BadRequestException(`${name} en fazla ${max} karakter olabilir.`);
  return s;
};
const localText = (v: unknown): LocalText => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: LocalText = {};
  for (const [k, t] of Object.entries(v)) if (/^[a-z]{2}(-[A-Z]{2})?$/.test(k) && typeof t === 'string' && t.trim()) out[k] = t.trim().slice(0, 2000);
  return out;
};
/** Only our own uploads (or nothing) may be used as pictures. */
const imageUrl = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  if (!/^\/api\/media\/[a-z0-9-]{8,64}\.(webp|png|jpg|gif)$/.test(s)) throw new BadRequestException('Görsel, Görseller bölümünden yüklenmiş olmalı.');
  return s;
};

/** Magic bytes → extension. SVG is refused on purpose (it can carry scripts). */
function sniffImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return { ext: 'png', mime: 'image/png' };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 6 && buf.toString('ascii', 0, 3) === 'GIF') return { ext: 'gif', mime: 'image/gif' };
  return null;
}

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private live: LiveService,
  ) {}

  private log(admin: AdminUser, action: string, target: string | null, detail?: unknown) {
    return this.prisma.adminLog.create({
      data: {
        adminId: admin.id,
        adminName: admin.username,
        action,
        target: target?.slice(0, 120) ?? null,
        detail: detail === undefined ? null : JSON.stringify(detail).slice(0, 60_000),
      },
    });
  }

  // ------------------------------------------------------------ dashboard

  async stats() {
    const now = Date.now();
    const day = new Date(now - 86_400_000);
    const week = new Date(now - 7 * 86_400_000);
    const online = new Date(now - 2 * 60_000);
    const [users, newDay, newWeek, activeDay, activeWeek, onlineNow, matchesDay, matchesWeek, revenue, revenueWeek, byKind, topItems, banned] =
      await Promise.all([
        this.prisma.user.count({ where: { role: { not: 'bot' } } }),
        this.prisma.user.count({ where: { createdAt: { gte: day }, role: { not: 'bot' } } }),
        this.prisma.user.count({ where: { createdAt: { gte: week }, role: { not: 'bot' } } }),
        this.prisma.user.count({ where: { lastSeenAt: { gte: day } } }),
        this.prisma.user.count({ where: { lastSeenAt: { gte: week } } }),
        this.prisma.user.count({ where: { lastSeenAt: { gte: online } } }),
        this.prisma.match.count({ where: { createdAt: { gte: day } } }),
        this.prisma.match.count({ where: { createdAt: { gte: week } } }),
        this.prisma.purchase.groupBy({ by: ['provider'], where: { status: 'completed' }, _sum: { priceCents: true }, _count: true }),
        this.prisma.purchase.groupBy({ by: ['provider'], where: { status: 'completed', createdAt: { gte: week } }, _sum: { priceCents: true }, _count: true }),
        this.prisma.match.groupBy({ by: ['gameType', 'kind'], where: { createdAt: { gte: week } }, _count: true }),
        this.prisma.userItem.groupBy({ by: ['itemId'], where: { pricePaid: { gt: 0 } }, _count: true, orderBy: { _count: { itemId: 'desc' } }, take: 10 }),
        this.prisma.user.count({ where: { bannedAt: { not: null } } }),
      ]);
    // New accounts per day for the last 14 days (Turkey time).
    const signups = await this.prisma.$queryRaw<{ d: string; c: bigint }[]>`
      SELECT DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '+03:00'), '%Y-%m-%d') AS d, COUNT(*) AS c
      FROM users WHERE created_at >= ${new Date(now - 14 * 86_400_000)} GROUP BY d ORDER BY d`;
    const matchesPerDay = await this.prisma.$queryRaw<{ d: string; c: bigint }[]>`
      SELECT DATE_FORMAT(CONVERT_TZ(created_at, '+00:00', '+03:00'), '%Y-%m-%d') AS d, COUNT(*) AS c
      FROM matches WHERE created_at >= ${new Date(now - 14 * 86_400_000)} GROUP BY d ORDER BY d`;
    const items = await this.prisma.item.findMany({ where: { id: { in: topItems.map((t) => t.itemId) } }, select: { id: true, name: true } });
    return {
      users,
      newDay,
      newWeek,
      activeDay,
      activeWeek,
      onlineNow,
      banned,
      matchesDay,
      matchesWeek,
      revenue: revenue.map((r) => ({ provider: r.provider, cents: r._sum.priceCents ?? 0, count: r._count })),
      revenueWeek: revenueWeek.map((r) => ({ provider: r.provider, cents: r._sum.priceCents ?? 0, count: r._count })),
      matchesByKind: byKind.map((k) => ({ game: k.gameType, kind: k.kind, count: k._count })),
      topItems: topItems.map((t) => ({ id: t.itemId, name: items.find((i) => i.id === t.itemId)?.name ?? t.itemId, sold: t._count })),
      signups: signups.map((r) => ({ day: r.d, count: Number(r.c) })),
      matchesPerDay: matchesPerDay.map((r) => ({ day: r.d, count: Number(r.c) })),
      translations: this.live.translationCount(),
    };
  }

  // ------------------------------------------------------------ players

  async users(q: string, page: number, filter: string) {
    const take = 25;
    const where: Prisma.UserWhereInput = {};
    const term = q.trim();
    if (term) where.OR = [{ username: { contains: term } }, { email: { contains: term } }, ...(Number.isInteger(Number(term)) ? [{ id: Number(term) }] : [])];
    if (filter === 'banned') where.bannedAt = { not: null };
    if (filter === 'admin') where.role = 'admin';
    if (filter === 'online') where.lastSeenAt = { gte: new Date(Date.now() - 2 * 60_000) };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (Math.max(1, page) - 1) * take,
        take,
        select: { id: true, username: true, email: true, avatar: true, coins: true, gems: true, xp: true, role: true, bannedAt: true, createdAt: true, lastSeenAt: true },
      }),
    ]);
    return { total, page, pages: Math.max(1, Math.ceil(total / take)), rows: rows.map((r) => ({ ...r, level: levelInfo(r.xp).level })) };
  }

  async user(id: number) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: {
        items: { include: { item: { select: { name: true, type: true, value: true } } }, orderBy: { acquiredAt: 'desc' } },
        ratings: true,
        settings: { select: { language: true } },
      },
    });
    if (!u) throw new NotFoundException('Oyuncu bulunamadı.');
    const [purchases, coinTxns, gemTxns, matches] = await Promise.all([
      this.prisma.purchase.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.coinTransaction.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 40 }),
      this.prisma.gemTransaction.findMany({ where: { userId: id }, orderBy: { id: 'desc' }, take: 40 }),
      this.prisma.matchPlayer.findMany({
        where: { userId: id },
        orderBy: { id: 'desc' },
        take: 20,
        select: { placement: true, finishTimeMs: true, coinsGained: true, xpGained: true, ratingChange: true, practice: true, match: { select: { id: true, gameType: true, kind: true, pieceCount: true, playerCount: true, createdAt: true } } },
      }),
    ]);
    const energy = settleEnergy({ energy: u.energy, at: u.energyAt, day: u.energyDay }, new Date());
    const { passwordHash: _hidden, ...safe } = u;
    return { ...safe, hasPassword: !!_hidden, owner: isOwnerName(u.username), energyNow: energy.energy, level: levelInfo(u.xp).level, purchases, coinTxns, gemTxns, matches };
  }

  async adjustCurrency(admin: AdminUser, id: number, currency: 'coins' | 'gems', rawAmount: unknown, rawNote: unknown) {
    await assertCanManage(this.prisma, admin, id);
    const amount = int(rawAmount, 'Miktar', -10_000_000, 10_000_000);
    if (!amount) throw new BadRequestException('Miktar 0 olamaz.');
    const note = str(rawNote, 'Açıklama', 120, false) || 'Yönetici düzeltmesi';
    await this.prisma.$transaction(async (tx) => {
      if (currency === 'coins') await applyCoins(tx, id, amount, 'admin', admin.username, note);
      else await applyGems(tx, id, amount, 'admin', admin.username, note);
    });
    await this.log(admin, `user.${currency}`, `#${id}`, { amount, note });
    return this.user(id);
  }

  async setEnergy(admin: AdminUser, id: number, raw: unknown) {
    await assertCanManage(this.prisma, admin, id);
    const energy = int(raw, 'Enerji', 0, 999);
    await this.prisma.user.update({ where: { id }, data: { energy, energyAt: new Date() } });
    await this.log(admin, 'user.energy', `#${id}`, { energy });
    return this.user(id);
  }

  async ban(admin: AdminUser, id: number, rawReason: unknown) {
    if (id === admin.id) throw new BadRequestException('Kendini yasaklayamazsın.');
    await assertCanManage(this.prisma, admin, id);
    const reason = str(rawReason, 'Sebep', 160, false) || null;
    await this.prisma.user.update({ where: { id }, data: { bannedAt: new Date(), banReason: reason } });
    await this.live.reloadBans();
    await this.log(admin, 'user.ban', `#${id}`, { reason });
    return this.user(id);
  }

  async unban(admin: AdminUser, id: number) {
    await assertCanManage(this.prisma, admin, id);
    await this.prisma.user.update({ where: { id }, data: { bannedAt: null, banReason: null } });
    await this.live.reloadBans();
    await this.log(admin, 'user.unban', `#${id}`);
    return this.user(id);
  }

  async setRole(admin: AdminUser, id: number, role: unknown) {
    if (typeof role !== 'string' || !ROLES.includes(role)) throw new BadRequestException('Rol geçersiz.');
    if (!admin.owner) throw new ForbiddenException('Yönetici yetkisini sadece ana yönetici verip alabilir.');
    if (id === admin.id && role !== 'admin') throw new BadRequestException('Kendi yöneticiliğini kaldıramazsın.');
    await this.prisma.user.update({ where: { id }, data: { role } });
    await this.log(admin, 'user.role', `#${id}`, { role });
    return this.user(id);
  }

  async grantItem(admin: AdminUser, id: number, rawItem: unknown) {
    await assertCanManage(this.prisma, admin, id);
    const itemId = str(rawItem, 'Ürün', 32);
    const item = await this.prisma.item.findUnique({ where: { id: itemId } });
    if (!item) throw new NotFoundException('Ürün bulunamadı.');
    await this.prisma.userItem.upsert({ where: { userId_itemId: { userId: id, itemId } }, create: { userId: id, itemId, pricePaid: 0, currency: 'coins' }, update: {} });
    await this.log(admin, 'user.grant', `#${id}`, { itemId });
    return this.user(id);
  }

  async revokeItem(admin: AdminUser, id: number, itemId: string) {
    await assertCanManage(this.prisma, admin, id);
    await this.prisma.userItem.deleteMany({ where: { userId: id, itemId } });
    // Unequip it if it was worn.
    const u = await this.prisma.user.findUnique({ where: { id }, select: { frameItemId: true, tableItemId: true } });
    if (u?.frameItemId === itemId) await this.prisma.user.update({ where: { id }, data: { frameItemId: null } });
    if (u?.tableItemId === itemId) await this.prisma.user.update({ where: { id }, data: { tableItemId: null } });
    await this.log(admin, 'user.revoke', `#${id}`, { itemId });
    return this.user(id);
  }

  // ------------------------------------------------------------ market items

  async items() {
    const [items, owners] = await Promise.all([
      this.prisma.item.findMany({ where: { managed: { not: 'deleted' } }, orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }] }),
      this.prisma.userItem.groupBy({ by: ['itemId'], _count: true }),
    ]);
    const count = new Map(owners.map((o) => [o.itemId, o._count]));
    return items.map((i) => ({ ...i, owners: count.get(i.id) ?? 0 }));
  }

  private cleanItem(body: Record<string, unknown>, partial: boolean) {
    const data: Prisma.ItemUpdateInput = {};
    if (!partial || body.type !== undefined) {
      if (typeof body.type !== 'string' || !ITEM_TYPES.includes(body.type)) throw new BadRequestException('Tür geçersiz.');
      data.type = body.type;
    }
    if (!partial || body.name !== undefined) data.name = str(body.name, 'Ad', 48);
    if (!partial || body.description !== undefined) data.description = str(body.description, 'Açıklama', 160, false);
    if (!partial || body.price !== undefined) data.price = int(body.price ?? 0, 'Altın fiyatı', 0, 1_000_000);
    if (!partial || body.gemPrice !== undefined) data.gemPrice = body.gemPrice === null || body.gemPrice === '' || body.gemPrice === undefined ? null : int(body.gemPrice, 'Elmas fiyatı', 1, 100_000);
    if (!partial || body.value !== undefined) {
      const value = str(body.value, 'Görünüm değeri', 255);
      // img:/api/media/... = an uploaded picture
      if (value.startsWith('img:')) imageUrl(value.slice(4));
      if (value.startsWith('imgs:')) imageUrl(value.slice(5));
      data.value = value;
    }
    if (!partial || body.rarity !== undefined) {
      if (typeof body.rarity !== 'string' || !RARITIES.includes(body.rarity)) throw new BadRequestException('Nadirlik geçersiz.');
      data.rarity = body.rarity;
    }
    if (body.sortOrder !== undefined) data.sortOrder = int(body.sortOrder, 'Sıra', -100_000, 100_000);
    if (body.active !== undefined) data.active = !!body.active;
    return data;
  }

  async createItem(admin: AdminUser, body: Record<string, unknown>) {
    const id = str(body.id, 'Ürün kodu', 32);
    if (!/^[a-z0-9-]+$/.test(id)) throw new BadRequestException('Ürün kodu sadece küçük harf, rakam ve tire içerebilir.');
    if (await this.prisma.item.findUnique({ where: { id } })) throw new BadRequestException('Bu ürün kodu zaten var.');
    const data = this.cleanItem(body, false) as Prisma.ItemCreateInput;
    const max = await this.prisma.item.aggregate({ _max: { sortOrder: true } });
    const item = await this.prisma.item.create({ data: { ...data, id, managed: 'admin', sortOrder: (data.sortOrder as number | undefined) ?? (max._max.sortOrder ?? 0) + 1 } });
    await this.log(admin, 'item.create', id, data);
    return item;
  }

  async updateItem(admin: AdminUser, id: string, body: Record<string, unknown>) {
    const before = await this.prisma.item.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Ürün bulunamadı.');
    const data = this.cleanItem(body, true);
    const item = await this.prisma.item.update({ where: { id }, data: { ...data, managed: 'admin' } });
    await this.log(admin, 'item.update', id, { before, after: data });
    return item;
  }

  /** One change (price, gem price, rarity, on sale) for many items at once. */
  async bulkItems(admin: AdminUser, body: Record<string, unknown>) {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 500) throw new BadRequestException('Ürün seçilmedi.');
    const raw = (body.set ?? {}) as Record<string, unknown>;
    const allowed = Object.fromEntries(Object.entries(raw).filter(([k]) => ['price', 'gemPrice', 'rarity', 'active'].includes(k)));
    if (!Object.keys(allowed).length) throw new BadRequestException('Değiştirilecek bir şey seçilmedi.');
    const data = this.cleanItem(allowed, true) as Prisma.ItemUpdateManyMutationInput;
    const r = await this.prisma.item.updateMany({ where: { id: { in: ids }, managed: { not: 'deleted' } }, data: { ...data, managed: 'admin' } });
    await this.log(admin, 'item.bulk', ids.join(',').slice(0, 180), { ids, set: data });
    return { ok: true, updated: r.count };
  }

  /** Back to how the code catalogue defines it (next restart writes the code values again). */
  async releaseItem(admin: AdminUser, id: string) {
    await this.prisma.item.update({ where: { id }, data: { managed: 'code' } });
    await this.log(admin, 'item.release', id);
    return { ok: true };
  }

  /**
   * Deletes items for good: owners lose them, worn ones are taken off. The row stays as
   * managed = 'deleted' (inactive, hidden from the panel) so old logs/mails still resolve and
   * the code catalogue never brings it back.
   */
  async deleteItems(admin: AdminUser, body: Record<string, unknown>) {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === 'string'))] : [];
    if (!ids.length || ids.length > 500) throw new BadRequestException('Silinecek ürün seçilmedi.');
    const items = await this.prisma.item.findMany({ where: { id: { in: ids }, managed: { not: 'deleted' } } });
    if (!items.length) throw new NotFoundException('Ürün bulunamadı.');
    const { ids: found, owned: result } = await retireItems(this.prisma, items.map((i) => i.id));
    await this.log(admin, 'item.delete', found.join(','), { ids: found, owned: result });
    return { ok: true, deleted: found.length, owned: result };
  }

  // ------------------------------------------------------------ live settings

  liveAll() {
    return {
      values: Object.fromEntries(LIVE_SECTIONS.map((k) => [k, this.live.section(k)])),
      defaults: this.live.defaults(),
      rev: this.live.currentRev(),
    };
  }

  private async checkSection(key: LiveSection, value: unknown) {
    if (!value || typeof value !== 'object') throw new BadRequestException('Ayar değeri geçersiz.');
    const v = value as Record<string, any>;
    if (key === 'economy') {
      for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && (n < 0 || !Number.isFinite(n))) throw new BadRequestException(`${k} negatif olamaz.`);
      if (v.energyMax !== undefined && v.energyMax < 1) throw new BadRequestException('Enerji üst sınırı en az 1 olmalı.');
      if (v.energyRegenMinutes !== undefined && v.energyRegenMinutes < 1) throw new BadRequestException('Enerji yenilenme süresi en az 1 dakika olmalı.');
      // Nested values too (energy offers, season-end gold…): no negatives, no NaN.
      const walk = (o: unknown, path: string): void => {
        if (typeof o === 'number') {
          if (!Number.isFinite(o) || o < 0) throw new BadRequestException(`${path} negatif veya geçersiz olamaz.`);
        } else if (o && typeof o === 'object') for (const [k, x] of Object.entries(o)) walk(x, path ? `${path}.${k}` : k);
      };
      walk(v, '');
      if (v.passXpPerTier !== undefined && v.passXpPerTier < 1) throw new BadRequestException('Sezon kademesi başına XP en az 1 olmalı.');
      if (v.referral !== undefined && !(Number.isInteger(v.referral?.level) && v.referral.level >= 1)) throw new BadRequestException('Davet ödülü seviyesi en az 1 olmalı.');
      if (v.energyHardCap !== undefined && v.energyHardCap < 1) throw new BadRequestException('Enerji tavanı en az 1 olmalı.');
      if (v.energyOffers !== undefined) {
        for (const [id, o] of Object.entries(v.energyOffers as Record<string, any>)) {
          if (!o || !Number.isInteger(o.energy) || o.energy < 1) throw new BadRequestException(`${id} teklifi en az 1 enerji vermeli.`);
          if (!(o.coins > 0) && !(o.gems > 0)) throw new BadRequestException(`${id} teklifinin bir fiyatı olmalı.`);
        }
      }
      if (v.dailyRewards !== undefined && (!Array.isArray(v.dailyRewards) || !v.dailyRewards.length || v.dailyRewards.some((n: unknown) => !Number.isInteger(n) || (n as number) < 0)))
        throw new BadRequestException('Günlük ödüller pozitif tam sayılardan oluşmalı.');
    }
    if (key === 'store') {
      for (const list of ['coinPackages', 'gemPackages', 'goldOffers']) {
        const arr = v[list];
        if (arr === undefined) continue;
        if (!Array.isArray(arr)) throw new BadRequestException(`${list} liste olmalı.`);
        const ids = new Set<string>();
        for (const p of arr) {
          if (!p || typeof p.id !== 'string' || !/^[a-z0-9-]{2,32}$/.test(p.id)) throw new BadRequestException('Paket kodu geçersiz (küçük harf, rakam, tire).');
          if (list !== 'goldOffers' && !p.id.startsWith(list === 'coinPackages' ? 'coins-' : 'gems-')) throw new BadRequestException(`${p.id}: altın paketleri "coins-", elmas paketleri "gems-" ile başlamalı.`);
          if (ids.has(p.id)) throw new BadRequestException(`${p.id} iki kez var.`);
          ids.add(p.id);
          for (const n of ['amount', 'bonus', 'priceCents', 'coins', 'gems']) if (p[n] !== undefined && (!Number.isInteger(p[n]) || p[n] < 0)) throw new BadRequestException(`${p.id}: ${n} geçersiz.`);
          if (list !== 'goldOffers') {
            if (!Number.isInteger(p.amount) || p.amount < 1) throw new BadRequestException(`${p.id}: miktar en az 1 olmalı.`);
            if (!Number.isInteger(p.priceCents) || p.priceCents < 1) throw new BadRequestException(`${p.id}: fiyat en az 1 sent olmalı.`);
          }
          if (p.image) imageUrl(p.image);
        }
      }
      if (v.bundles !== undefined) await this.checkBundles(v.bundles);
    }
    if (key === 'icons') {
      for (const [name, url] of Object.entries(v)) {
        if (!/^[a-z0-9/_-]{2,80}$/.test(name)) throw new BadRequestException(`İkon adı geçersiz: ${name}`);
        if (url) imageUrl(url);
      }
    }
    if (key === 'notifications') {
      const rules = (v.rules ?? {}) as Record<string, { keep?: unknown; days?: unknown }>;
      for (const [kind, r] of Object.entries(rules)) {
        const choices = NOTE_KEEP_CHOICES[kind];
        if (!choices) throw new BadRequestException(`Bilinmeyen bildirim türü: ${kind}`);
        if (!choices.includes(r?.keep as NoteKeep)) throw new BadRequestException(`${kind}: bu seçenek kullanılamaz.`);
        const days = Number(r?.days ?? 0);
        if (r?.keep === 'days' && (!Number.isInteger(days) || days < 1 || days > 365)) throw new BadRequestException(`${kind}: gün 1-365 arası olmalı.`);
      }
    }
    if (key === 'languages' && Array.isArray(v.extra)) {
      for (const l of v.extra) if (!l || !/^[a-z]{2}(-[A-Z]{2})?$/.test(l.id) || !l.label) throw new BadRequestException('Dil kodu "pt" veya "pt-BR" biçiminde olmalı ve adı boş olmamalı.');
    }
  }

  /** Item bundles (Kampanyalar): sold for gems, 2-8 real market items each. */
  private async checkBundles(list: unknown) {
    if (!Array.isArray(list)) throw new BadRequestException('Kampanya paketleri liste olmalı.');
    const ids = new Set<string>();
    const all = [...new Set(list.flatMap((b: any) => (Array.isArray(b?.itemIds) ? b.itemIds : [])))].filter((x) => typeof x === 'string');
    const items = new Map((await this.prisma.item.findMany({ where: { id: { in: all as string[] } } })).map((i) => [i.id, i]));
    for (const b of list as any[]) {
      if (!b || typeof b.id !== 'string' || !/^bundle-[a-z0-9-]{2,25}$/.test(b.id)) throw new BadRequestException('Kampanya kodu "bundle-" ile başlamalı (küçük harf, rakam, tire).');
      if (ids.has(b.id)) throw new BadRequestException(`${b.id} iki kez var.`);
      ids.add(b.id);
      if (!b.name || typeof b.name !== 'object' || !String(b.name.tr ?? '').trim()) throw new BadRequestException(`${b.id}: Türkçe ad boş olamaz.`);
      if (!Number.isInteger(b.gems) || b.gems < 1) throw new BadRequestException(`${b.id}: elmas fiyatı en az 1 olmalı.`);
      if (!Array.isArray(b.itemIds) || b.itemIds.length < 2 || b.itemIds.length > 8) throw new BadRequestException(`${b.id}: pakette 2-8 ürün olmalı.`);
      if (new Set(b.itemIds).size !== b.itemIds.length) throw new BadRequestException(`${b.id}: aynı ürün iki kez var.`);
      let worth = 0;
      for (const id of b.itemIds) {
        const item = items.get(id);
        if (!item) throw new BadRequestException(`${b.id}: "${id}" diye bir ürün yok.`);
        if (isFreeItem(item)) throw new BadRequestException(`${b.id}: "${item.name}" zaten ücretsiz.`);
        if (SEASON_ONLY_IDS.has(id)) throw new BadRequestException(`${b.id}: "${item.name}" sezon bileti ödülü, satılamaz.`);
        worth += item.gemPrice ?? Math.max(1, Math.round(item.price / 20));
      }
      if (b.gems > worth) throw new BadRequestException(`${b.id}: paket fiyatı (${b.gems}) ürünlerin tek tek değerinden (${worth}) pahalı olamaz.`);
      for (const k of ['startsAt', 'endsAt']) if (b[k] && Number.isNaN(Date.parse(b[k]))) throw new BadRequestException(`${b.id}: tarih geçersiz.`);
      if (b.startsAt && b.endsAt && Date.parse(b.startsAt) >= Date.parse(b.endsAt)) throw new BadRequestException(`${b.id}: bitiş başlangıçtan sonra olmalı.`);
      if (b.image) imageUrl(b.image);
    }
  }

  async saveLive(admin: AdminUser, key: string, value: unknown) {
    if (!(LIVE_SECTIONS as string[]).includes(key)) throw new NotFoundException('Böyle bir ayar bölümü yok.');
    await this.checkSection(key as LiveSection, value);
    const merged = await this.live.saveSection(key as LiveSection, value, admin.id);
    await this.log(admin, `live.${key}`, key, value);
    return merged;
  }

  async resetLive(admin: AdminUser, key: string) {
    if (!(LIVE_SECTIONS as string[]).includes(key)) throw new NotFoundException('Böyle bir ayar bölümü yok.');
    const value = await this.live.resetSection(key as LiveSection);
    await this.log(admin, `live.${key}.reset`, key);
    return value;
  }

  // ------------------------------------------------------------ campaigns

  campaigns() {
    return this.prisma.campaign.findMany({ orderBy: [{ endsAt: 'desc' }] });
  }

  private cleanCampaign(body: Record<string, unknown>) {
    if (typeof body.kind !== 'string' || !CAMPAIGN_KINDS.includes(body.kind)) throw new BadRequestException('Kampanya türü geçersiz.');
    const startsAt = new Date(String(body.startsAt));
    const endsAt = new Date(String(body.endsAt));
    if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) throw new BadRequestException('Başlangıç ve bitiş tarihi gerekli.');
    if (endsAt <= startsAt) throw new BadRequestException('Bitiş, başlangıçtan sonra olmalı.');
    const ctaRoute = str(body.ctaRoute, 'Buton hedefi', 80, false) || null;
    if (ctaRoute && !/^\/[a-z0-9/_-]*$/.test(ctaRoute)) throw new BadRequestException('Buton hedefi "/market" gibi bir oyun içi adres olmalı.');
    const out = {
      name: str(body.name, 'Kampanya adı', 80),
      kind: body.kind,
      title: JSON.stringify(localText(body.title)),
      body: JSON.stringify(localText(body.body)),
      ctaLabel: JSON.stringify(localText(body.ctaLabel)),
      imageUrl: imageUrl(body.imageUrl),
      ctaRoute,
      startsAt,
      endsAt,
      active: body.active === undefined ? true : !!body.active,
      priority: int(body.priority ?? 0, 'Öncelik', -1000, 1000),
      discountPct: int(body.discountPct ?? 0, 'İndirim', 0, 90),
      bonusPct: int(body.bonusPct ?? 0, 'Bonus', 0, 500),
      boostPct: int(body.boostPct ?? 100, 'Ödül çarpanı', 100, 500),
      targets: str(body.targets, 'Hedefler', 500, false),
    };
    // An empty target list means nothing: "everything" must be chosen on purpose ("*").
    if (out.kind === 'sale' && !String(out.targets ?? '').split(',').some((t) => t.trim())) {
      throw new BadRequestException('İndirim veya bonus için en az bir hedef seç (her şey için "*").');
    }
    return out;
  }

  async createCampaign(admin: AdminUser, body: Record<string, unknown>) {
    const data = this.cleanCampaign(body);
    const c = await this.prisma.campaign.create({ data });
    await this.live.reloadCampaigns();
    await this.log(admin, 'campaign.create', `#${c.id} ${c.name}`, data);
    return c;
  }

  async updateCampaign(admin: AdminUser, id: number, body: Record<string, unknown>) {
    const data = this.cleanCampaign(body);
    const c = await this.prisma.campaign.update({ where: { id }, data });
    await this.live.reloadCampaigns();
    await this.log(admin, 'campaign.update', `#${id} ${c.name}`, data);
    return c;
  }

  async deleteCampaign(admin: AdminUser, id: number) {
    const c = await this.prisma.campaign.delete({ where: { id } });
    await this.live.reloadCampaigns();
    await this.log(admin, 'campaign.delete', `#${id} ${c.name}`);
    return { ok: true };
  }

  // ------------------------------------------------------------ translations

  async translations(lang: string) {
    const rows = await this.prisma.translation.findMany({ where: { lang }, orderBy: { key: 'asc' } });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  /** entries: key → text. An empty text removes the override (the built-in text shows again). */
  async saveTranslations(admin: AdminUser, rawLang: unknown, entries: unknown) {
    const lang = str(rawLang, 'Dil', 8);
    if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) throw new BadRequestException('Dil kodu geçersiz.');
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new BadRequestException('Çeviriler geçersiz.');
    const list = Object.entries(entries as Record<string, unknown>);
    if (list.length > 5000) throw new BadRequestException('Tek seferde en fazla 5000 metin.');
    const ops: Prisma.PrismaPromise<unknown>[] = [];
    for (const [key, value] of list) {
      if (!/^[A-Za-z0-9_.-]{1,120}$/.test(key)) throw new BadRequestException(`Anahtar geçersiz: ${key}`);
      const text = typeof value === 'string' ? value : '';
      if (text.length > 4000) throw new BadRequestException(`${key}: metin çok uzun.`);
      ops.push(
        text.trim()
          ? this.prisma.translation.upsert({ where: { lang_key: { lang, key } }, create: { lang, key, value: text }, update: { value: text } })
          : this.prisma.translation.deleteMany({ where: { lang, key } }),
      );
    }
    await this.prisma.$transaction(ops);
    await this.live.reloadTranslations();
    await this.log(admin, 'i18n.save', lang, { count: list.length, keys: list.slice(0, 50).map(([k]) => k) });
    return this.translations(lang);
  }

  // ------------------------------------------------------------ images

  assets() {
    return this.prisma.asset.findMany({ orderBy: { id: 'desc' } });
  }

  async upload(admin: AdminUser, file: UploadedFile | undefined, rawLabel: unknown) {
    if (!file?.buffer?.length) throw new BadRequestException('Dosya seçilmedi.');
    const kind = sniffImage(file.buffer);
    if (!kind) throw new BadRequestException('Sadece WEBP, PNG, JPG veya GIF yüklenebilir.');
    const name = `${randomBytes(9).toString('hex')}.${kind.ext}`;
    writeFileSync(join(UPLOAD_DIR, name), file.buffer);
    const label = str(rawLabel, 'Etiket', 120, false) || file.originalname.slice(0, 120);
    const asset = await this.prisma.asset.create({ data: { file: name, label, mime: kind.mime, size: file.size, createdBy: admin.id } });
    await this.log(admin, 'asset.upload', name, { label, size: file.size });
    return { ...asset, url: `/api/media/${name}` };
  }

  async deleteAsset(admin: AdminUser, id: number) {
    const a = await this.prisma.asset.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Görsel bulunamadı.');
    const url = `/api/media/${a.file}`;
    // Refuse while it is still in use somewhere (it would show as a broken picture).
    const icons = JSON.stringify(this.live.section('icons'));
    const store = JSON.stringify(this.live.section('store'));
    const [items, campaigns] = await Promise.all([
      this.prisma.item.count({ where: { OR: [{ value: `img:${url}` }, { value: `imgs:${url}` }] } }),
      this.prisma.campaign.count({ where: { imageUrl: url } }),
    ]);
    if (icons.includes(url) || store.includes(url) || items || campaigns) throw new BadRequestException('Bu görsel hâlâ kullanılıyor; önce kullanıldığı yerden kaldır.');
    await this.prisma.asset.delete({ where: { id } });
    try {
      unlinkSync(join(UPLOAD_DIR, a.file));
    } catch {
      /* already gone */
    }
    await this.log(admin, 'asset.delete', a.file, { label: a.label });
    return { ok: true };
  }

  // ------------------------------------------------------------ purchases

  async purchases(status: string, page: number) {
    const take = 30;
    const where: Prisma.PurchaseWhereInput = status ? { status } : {};
    const [total, rows] = await Promise.all([
      this.prisma.purchase.count({ where }),
      this.prisma.purchase.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (Math.max(1, page) - 1) * take, take, include: { user: { select: { username: true } } } }),
    ]);
    return { total, page, pages: Math.max(1, Math.ceil(total / take)), rows };
  }

  /**
   * Marks an order refunded and takes back everything it gave. If the player already spent it,
   * the balance goes negative (a debt they must earn back before spending again), so buying,
   * spending and refunding can't be used to keep items for free.
   */
  async refund(admin: AdminUser, id: string) {
    const p = await this.prisma.purchase.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Sipariş bulunamadı.');
    const taken = await this.prisma.$transaction(async (tx) => {
      // Flip the status first and only once: two refunds at the same time can't both take it back.
      const flipped = await tx.purchase.updateMany({ where: { id, status: 'completed' }, data: { status: 'refunded' } });
      if (flipped.count === 0) throw new BadRequestException('Sadece tamamlanmış siparişler iade edilir.');
      if (p.coins) await applyCoins(tx, p.userId, -p.coins, 'refund', p.id, 'Sipariş iadesi');
      if (p.gems) await applyGems(tx, p.userId, -p.gems, 'refund', p.id, 'Sipariş iadesi');
      return { coins: p.coins, gems: p.gems };
    });
    await this.log(admin, 'purchase.refund', id, taken);
    return { ok: true, ...taken };
  }

  // ------------------------------------------------------------ log

  async logs(page: number, action: string) {
    const take = 50;
    const where: Prisma.AdminLogWhereInput = action ? { action: { startsWith: action } } : {};
    const [total, rows] = await Promise.all([
      this.prisma.adminLog.count({ where }),
      this.prisma.adminLog.findMany({ where, orderBy: { id: 'desc' }, skip: (Math.max(1, page) - 1) * take, take }),
    ]);
    return { total, page, pages: Math.max(1, Math.ceil(total / take)), rows };
  }
}
