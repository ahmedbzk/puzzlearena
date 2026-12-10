/**
 * Clan badges. The drawn crests (src/assets/art/clan, 320 px with a 128 px copy) are the ones
 * offered when founding a clan; the first clans picked a game icon and keep showing it.
 * Keep in step with CLAN_ART_BADGES / CLAN_ICON_BADGES in server/src/clans/clan-rules.ts.
 */
export const CLAN_ART_BADGES = [
  'sun', 'moon', 'star', 'phoenix', 'galaxy', 'guard', 'storm', 'crystal', 'hourglass', 'compass',
  'dragon', 'royal', 'snowflake', 'flame', 'rune', 'puzzlekey', 'owl', 'meteor', 'laurel', 'anchor',
  'eagle', 'pegasus', 'lotus', 'kraken', 'gauntlet', 'hammer', 'eye', 'harp', 'bear', 'crosskeys',
  'wolf', 'tree', 'egg', 'lion', 'griffin', 'sword', 'helmet', 'book', 'grail', 'tiger',
] as const;

const ART = new Set<string>(CLAN_ART_BADGES);

export function isArtBadge(badge: string | null | undefined): boolean {
  return !!badge && ART.has(badge);
}
