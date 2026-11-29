/** Display data for league tiers (rules live on the server, see server/src/users/progression.ts). */
export const TIER_STYLE: Record<string, { icon: string; color: string }> = {
  Bronz: { icon: '🥉', color: '#f59e6b' },
  Gümüş: { icon: '🥈', color: '#cbd5e1' },
  Altın: { icon: '🥇', color: '#fbbf24' },
  Platin: { icon: '💠', color: '#67e8f9' },
  Elmas: { icon: '💎', color: '#c084fc' },
};

export const TIER_TABLE = [
  { name: 'Bronz', range: '0 – 1099' },
  { name: 'Gümüş', range: '1100 – 1249' },
  { name: 'Altın', range: '1250 – 1399' },
  { name: 'Platin', range: '1400 – 1599' },
  { name: 'Elmas', range: '1600+' },
];

export function tierStyle(tier: string | undefined | null) {
  return TIER_STYLE[tier ?? ''] ?? TIER_STYLE['Bronz'];
}

export const MEDALS = ['🥇', '🥈', '🥉'];

export function medal(place: number): string {
  return MEDALS[place - 1] ?? `${place}.`;
}

export const RARITY_LABEL: Record<string, { label: string; color: string }> = {
  common: { label: 'Sıradan', color: '#94a3b8' },
  rare: { label: 'Nadir', color: '#38bdf8' },
  epic: { label: 'Epik', color: '#c084fc' },
  legendary: { label: 'Efsanevi', color: '#fbbf24' },
};

export const PICTURE_NAMES: Record<string, string> = {
  sunset: 'Gün Batımı',
  aurora: 'Kutup Işıkları',
  crystal: 'Kristal',
  synthwave: 'Neon Şehir',
  custom: 'Kendi resmi',
};

/** "29.11.2026 20:27" in the viewer's local time. */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h ? `${h} sa ${m} dk` : `${m} dk`;
}
