/**
 * Item bundles ("Kampanyalar"): a few market items sold together, for gems only, cheaper
 * than buying them one by one. The defaults live here; the admin panel edits them as
 * LIVE.store.bundles (Paketler & Fiyatlar), so a campaign can start or end without an update.
 *
 * No Nest imports: live-config.ts imports this file.
 */
import type { LocalText } from '../live/live-config';

export interface BundleDef {
  /** "bundle-<name>"; also the gem ledger's reference. */
  id: string;
  name: LocalText;
  description: LocalText;
  /** Market item ids in the bundle (2-8, no free or season-pass items). */
  itemIds: string[];
  /** Gem price of the whole bundle. */
  gems: number;
  badge?: LocalText;
  /** Uploaded picture shown on the card; empty = the items themselves. */
  image?: string;
  /** Sold from / until (ISO date-time); empty = no limit. */
  startsAt?: string;
  endsAt?: string;
  active: boolean;
}

/** Gem value of one item: its gem price, or gold at 20 gold per gem. */
export function gemWorth(item: { price: number; gemPrice: number | null }): number {
  if (item.gemPrice !== null && item.gemPrice !== undefined) return item.gemPrice;
  return Math.max(1, Math.round(item.price / 20));
}

/**
 * What a player pays. Items they already own come off the price at the bundle's own
 * discount, so the bundle never charges twice for the same item.
 */
export function bundlePrice(gems: number, worthAll: number, worthMissing: number): number {
  if (worthMissing <= 0) return 0;
  if (worthMissing >= worthAll || worthAll <= 0) return gems;
  return Math.max(1, Math.round((gems * worthMissing) / worthAll));
}

/** Is the bundle on sale right now? */
export function bundleOnSale(b: BundleDef, now = Date.now()): boolean {
  if (!b.active) return false;
  if (b.startsAt && Date.parse(b.startsAt) > now) return false;
  if (b.endsAt && Date.parse(b.endsAt) <= now) return false;
  return true;
}

const t = (tr: string, en: string): LocalText => ({ tr, en });

export const BUNDLES: BundleDef[] = [
  {
    id: 'bundle-starter',
    name: t('Hoş Geldin Paketi', 'Welcome Pack'),
    description: t('Yeni başlayanlara: sevimli avatar, çerçeve, masa ve iki ifade.', 'For new players: a cute avatar, frame, table and two emotes.'),
    itemIds: ['avatar-art-astropug', 'frame-art-wildvine', 'table-felt', 'emote-art-hello', 'emote-art-handshake'],
    gems: 15,
    badge: t('Yeni oyunculara', 'For new players'),
    active: true,
  },
  {
    id: 'bundle-dragon',
    name: t('Ejderha Efsanesi', 'Dragon Legend'),
    description: t('Yeşim ejderha, alevli ejder halkası, lav gölü masası ve alev ifadesi.', 'Jade dragon, flaming dragon ring, lava lake table and a fire emote.'),
    itemIds: ['avatar-art-jadedragon', 'frame-art-ouroboros', 'table-anim-lava', 'emote-art-onfire'],
    gems: 135,
    badge: t('En popüler', 'Most popular'),
    active: true,
  },
  {
    id: 'bundle-space',
    name: t('Uzay Kâşifi', 'Space Explorer'),
    description: t('Astronot, kozmik kedi, Satürn halkası, canlı galaksi masası ve UFO.', 'Astronaut, cosmic cat, Saturn ring, living galaxy table and a UFO.'),
    itemIds: ['avatar-art-astronaut', 'avatar-art-cosmocat', 'frame-art-hologram', 'table-anim-galaxy', 'emote-art-ufo'],
    gems: 159,
    active: true,
  },
  {
    id: 'bundle-winter',
    name: t('Kış Masalı', 'Winter Tale'),
    description: t('Kutup ayısı, dondurmacı yeti, buz sarkıtı çerçeve, kar yağışı masası ve "Dondum".', 'Polar bear, ice-cream yeti, icicle frame, snowfall table and "Frozen".'),
    itemIds: ['avatar-art-sailorpenguin', 'avatar-art-yeti', 'frame-art-frostring', 'table-anim-snow', 'emote-art-frozen'],
    gems: 45,
    badge: t('Sınırlı süre', 'Limited time'),
    endsAt: '2027-01-15T21:00:00.000Z',
    active: true,
  },
  {
    id: 'bundle-royal',
    name: t('Kraliyet Hazinesi', 'Royal Treasure'),
    description: t('Aslan kral, şampiyon tacı, kraliyet masası, hazine sandığı ve "Kral Benim".', 'Lion king, champion crown, royal table, treasure chest and "I am the king".'),
    itemIds: ['avatar-art-lionking', 'frame-art-champion', 'table-royal', 'emote-art-treasure', 'emote-art-champ'],
    gems: 169,
    badge: t('En iyi değer', 'Best value'),
    active: true,
  },
];
