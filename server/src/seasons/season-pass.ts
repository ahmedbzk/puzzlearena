import { TZ_OFFSET_MS } from '../common/time';
import { CatalogItem, SEASON_ITEMS } from '../shop/catalog';

/**
 * Season pass rules. A season is one calendar month (Turkey time); every season
 * uses the same reward track. Season XP = every XP the account earns (see season-xp.ts).
 */
export const PASS_TIERS = 30;
export const XP_PER_TIER = 150;
export const PREMIUM_PRICE = 600;

/** End-of-season league reward per tier (only for players with a ranked match that season). */
export const SEASON_END_COINS: Record<string, number> = {
  Bronz: 50,
  Gümüş: 100,
  Altın: 200,
  Platin: 350,
  Elmas: 500,
};

/** Soft reset at the start of a new season: halfway back to 1000. */
export function softResetRating(rating: number): number {
  return Math.round(1000 + (rating - 1000) / 2);
}

export type PassReward = { kind: 'coins'; amount: number } | { kind: 'item'; itemId: string };
export type Track = 'free' | 'premium';

/** Cosmetic tiers; every other tier gives coins. */
const FREE_ITEMS: Record<number, string> = {
  10: 'emote-season-star',
  20: 'avatar-season-comet',
  30: 'frame-season-silver',
};
const PREMIUM_ITEMS: Record<number, string> = {
  5: 'emote-season-trophy',
  10: 'avatar-season-peacock',
  15: 'table-season-galaxy',
  20: 'emote-season-gem',
  25: 'avatar-season-dragon',
  30: 'frame-season-gold',
};

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Free: 20 → 60 coins across the track. Premium: 40 → 120 coins. */
function coinsFor(track: Track, tier: number): number {
  const t = (tier - 1) / (PASS_TIERS - 1);
  return track === 'free' ? round5(20 + 40 * t) : round5(40 + 80 * t);
}

export function rewardFor(track: Track, tier: number): PassReward {
  const itemId = (track === 'free' ? FREE_ITEMS : PREMIUM_ITEMS)[tier];
  return itemId ? { kind: 'item', itemId } : { kind: 'coins', amount: coinsFor(track, tier) };
}

const ITEM_BY_ID = new Map<string, CatalogItem>(SEASON_ITEMS.map((i) => [i.id, i]));

/** Reward as the client shows it. */
export function describeReward(r: PassReward) {
  if (r.kind === 'coins') {
    return { kind: 'coins' as const, amount: r.amount, name: `${r.amount} Altın`, value: '🪙', type: 'coins', rarity: 'common' };
  }
  const item = ITEM_BY_ID.get(r.itemId);
  if (!item) throw new Error(`Season item missing from catalog: ${r.itemId}`);
  return { kind: 'item' as const, itemId: item.id, name: item.name, value: item.value, type: item.type, rarity: item.rarity };
}

const MONTHS_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** "2026-12" → "Sezon Aralık 2026". */
export function seasonName(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return `Sezon ${MONTHS_TR[m - 1]} ${y}`;
}

/** Start/end instants (UTC) of a season key, Turkey time. */
export function seasonWindow(key: string): { start: Date; end: Date } {
  const [y, m] = key.split('-').map(Number);
  return {
    start: new Date(Date.UTC(y, m - 1, 1) - TZ_OFFSET_MS),
    end: new Date(Date.UTC(y, m, 1) - TZ_OFFSET_MS),
  };
}
