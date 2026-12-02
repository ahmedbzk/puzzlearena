/**
 * Real-money coin packages.
 *
 * Prices are in USD cents: Steam sells in USD in Turkey (regional USD pricing),
 * and Steam converts for other regions. In the Steam build the same package ids
 * become Steam microtransaction items (ISteamMicroTxn/InitTxn → overlay → FinalizeTxn).
 */
export interface CoinPackage {
  id: string;
  name: string;
  coins: number;
  bonus: number;
  priceCents: number;
  badge?: string;
}

export const COIN_PACKAGES: CoinPackage[] = [
  { id: 'coins-300', name: 'Altın Kesesi', coins: 300, bonus: 0, priceCents: 99 },
  { id: 'coins-1000', name: 'Altın Torbası', coins: 1000, bonus: 100, priceCents: 299 },
  { id: 'coins-2500', name: 'Altın Sandığı', coins: 2500, bonus: 400, priceCents: 699, badge: 'En popüler' },
  { id: 'coins-6000', name: 'Hazine', coins: 6000, bonus: 1500, priceCents: 1499, badge: 'En iyi değer' },
];

/** Real-money gem packages (premium currency). Same order flow as coin packages. */
export interface GemPackage {
  id: string;
  name: string;
  gems: number;
  bonus: number;
  priceCents: number;
  badge?: string;
}

export const GEM_PACKAGES: GemPackage[] = [
  { id: 'gems-60', name: 'Avuç Elmas', gems: 60, bonus: 0, priceCents: 99 },
  { id: 'gems-330', name: 'Elmas Kesesi', gems: 300, bonus: 30, priceCents: 499 },
  { id: 'gems-700', name: 'Elmas Sandığı', gems: 600, bonus: 100, priceCents: 999, badge: 'En popüler' },
  { id: 'gems-1500', name: 'Elmas Hazinesi', gems: 1200, bonus: 300, priceCents: 1999, badge: 'En iyi değer' },
];

/** Gold bought with gems (in-game exchange, no real money): 1 gem ≈ 20 gold, more on bigger packs. */
export interface GoldOffer {
  id: string;
  name: string;
  coins: number;
  gems: number;
  badge?: string;
}

export const GOLD_OFFERS: GoldOffer[] = [
  { id: 'gold-500', name: 'Altın Kesesi', coins: 500, gems: 25 },
  { id: 'gold-1100', name: 'Altın Torbası', coins: 1100, gems: 50, badge: '+10%' },
  { id: 'gold-2400', name: 'Altın Sandığı', coins: 2400, gems: 100, badge: '+20%' },
  { id: 'gold-6500', name: 'Altın Hazinesi', coins: 6500, gems: 250, badge: '+30%' },
];
