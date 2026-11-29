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
