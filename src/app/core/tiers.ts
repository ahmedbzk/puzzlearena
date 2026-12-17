import { currentLocale, localizedRecord, translate } from './i18n/i18n.service';

/** Display data for league tiers (rules live on the server, see server/src/users/progression.ts). */
export const TIER_STYLE: Record<string, { icon: string; art: string; color: string }> = {
  Bronz: { icon: '🥉', art: 'tier-bronze', color: '#f59e6b' },
  Gümüş: { icon: '🥈', art: 'tier-silver', color: '#cbd5e1' },
  Altın: { icon: '🥇', art: 'tier-gold', color: '#fbbf24' },
  Platin: { icon: '💠', art: 'tier-platinum', color: '#67e8f9' },
  Elmas: { icon: '💎', art: 'tier-diamond', color: '#c084fc' },
};

export const TIER_TABLE = [
  { name: 'Bronz', range: '0 – 1099' },
  { name: 'Gümüş', range: '1100 – 1249' },
  { name: 'Altın', range: '1250 – 1399' },
  { name: 'Platin', range: '1400 – 1599' },
  { name: 'Elmas', range: '1600+' },
];

/** Tier names arrive from the server in Turkish ('Bronz'…); this shows them in the active language. */
export function tierName(tier: string | undefined | null): string {
  const t = tier ?? '';
  return TIER_STYLE[t] ? translate('tier.' + t) : t;
}

export function tierStyle(tier: string | undefined | null): { icon: string; art: string; color: string; name: string } {
  const key = TIER_STYLE[tier ?? ''] ? (tier as string) : 'Bronz';
  return { ...TIER_STYLE[key], name: tierName(key) };
}

export const MEDALS = ['🥇', '🥈', '🥉'];
/** Drawn podium medals (the same art as the Gold / Silver / Bronze leagues). */
export const MEDAL_ART = ['tier-gold', 'tier-silver', 'tier-bronze'];

export function medal(place: number): string {
  return MEDALS[place - 1] ?? `${place}.`;
}

export const RARITY_LABEL: Record<string, { label: string; color: string }> = {
  common: { label: 'Sıradan', color: '#94a3b8' },
  rare: { label: 'Nadir', color: '#38bdf8' },
  epic: { label: 'Epik', color: '#c084fc' },
  legendary: { label: 'Efsanevi', color: '#fbbf24' },
  priceless: { label: 'Paha Biçilemez', color: '#ff5fd2' },
};
for (const [id, r] of Object.entries(RARITY_LABEL)) Object.defineProperty(r, 'label', { enumerable: true, get: () => translate('rarity.' + id) });

/** How a match was played, for labels. */
export const KIND_LABELS: Record<string, string> = localizedRecord('kind.', ['bots', 'quick', 'ranked', 'duel', 'royale', 'private', 'teams', 'daily', 'rush']);

export const PICTURE_NAMES: Record<string, string> = localizedRecord('picture.', [
  'sunset', 'aurora', 'crystal', 'synthwave', 'cappadocia', 'reef', 'nightcity', 'autumn', 'desert', 'lavender', 'galaxy', 'cards', 'custom',
]);

/** "29.11.2026 20:27" in the viewer's local time. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(currentLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? translate('time.hm', { h, m }) : translate('time.m', { m });
}
