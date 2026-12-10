/** Clan rules with no database: names, roles, the weekly chest. */

export type ClanRole = 'leader' | 'officer' | 'member';

export const CLAN_MAX_MEMBERS = 30;
/** Gold to found a clan (about 25 matches' worth). */
export const CLAN_CREATE_COST = 300;
/** Clans open at this player level (founding and joining). */
export const CLAN_UNLOCK_LEVEL = 5;
/** Clan chat lines kept per clan. */
export const CLAN_CHAT_KEEP = 100;

/** Drawn crests (assets/art/clan) offered when founding a clan or changing its badge. */
export const CLAN_ART_BADGES = ['sun', 'moon', 'star', 'phoenix', 'galaxy', 'guard', 'storm', 'crystal', 'hourglass', 'compass', 'dragon', 'royal', 'snowflake', 'flame', 'rune', 'puzzlekey', 'owl', 'meteor', 'laurel', 'anchor', 'eagle', 'pegasus', 'lotus', 'kraken', 'gauntlet', 'hammer', 'eye', 'harp', 'bear', 'crosskeys', 'wolf', 'tree', 'egg', 'lion', 'griffin', 'sword', 'helmet', 'book', 'grail', 'tiger'] as const;
/** The first badges were game icons: clans that picked one keep it. */
export const CLAN_ICON_BADGES = ['shieldlevel', 'crown', 'trophy', 'swords', 'gem', 'energy', 'tornado', 'freeze', 'dice', 'ghost', 'jigsaw', 'sudoku', 'memory', 'chest', 'bulb', 'key'] as const;
export const CLAN_BADGES = [...CLAN_ART_BADGES, ...CLAN_ICON_BADGES] as const;
export const CLAN_COLORS = ['#f59e0b', '#ef4444', '#ec4899', '#a855f7', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#84cc16', '#94a3b8'] as const;

/**
 * Weekly chest: the clan's total points (members' XP that week) open a tier. Every member
 * who earned at least one point that week opens it once the week is over.
 */
export const CLAN_CHEST_TIERS = [
  { min: 1000, coins: 60 },
  { min: 3000, coins: 150 },
  { min: 8000, coins: 300 },
] as const;

/** 0 = no chest, 1-3 = tier. */
export function chestTier(points: number): number {
  let tier = 0;
  CLAN_CHEST_TIERS.forEach((t, i) => {
    if (points >= t.min) tier = i + 1;
  });
  return tier;
}

export class ClanRuleError extends Error {}

/** 3-20 characters: letters (any language), digits, spaces, - and _. */
export function cleanClanName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 3 || name.length > 20) throw new ClanRuleError('Klan adı 3-20 karakter olmalı.');
  if (!/^[\p{L}\p{N} _-]+$/u.test(name)) throw new ClanRuleError('Klan adında yalnız harf, rakam, boşluk, - ve _ olabilir.');
  return name;
}

/** 2-4 letters or digits, stored upper-case. */
export function cleanClanTag(raw: unknown): string {
  const tag = typeof raw === 'string' ? raw.trim().toLocaleUpperCase('en') : '';
  if (!/^[A-Z0-9]{2,4}$/.test(tag)) throw new ClanRuleError('Klan etiketi 2-4 harf veya rakam olmalı (A-Z, 0-9).');
  return tag;
}

export function cleanClanDescription(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (text.length > 160) throw new ClanRuleError('Açıklama en fazla 160 karakter olabilir.');
  return text;
}

const RANK: Record<ClanRole, number> = { leader: 3, officer: 2, member: 1 };

/** The leader removes officers and members; officers remove members only. */
export function canKick(actor: ClanRole, target: ClanRole): boolean {
  return actor !== 'member' && RANK[actor] > RANK[target];
}

export function canManageRequests(role: ClanRole): boolean {
  return role === 'leader' || role === 'officer';
}

/** Who leads when the leader leaves: the longest-serving officer, else the longest-serving member. */
export function nextLeader<T extends { userId: number; role: string; joinedAt: Date }>(members: T[], leaving: number): T | null {
  const rest = members.filter((m) => m.userId !== leaving).sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime());
  return rest.find((m) => m.role === 'officer') ?? rest[0] ?? null;
}
