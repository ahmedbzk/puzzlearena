/**
 * Live settings: everything the admin panel can change while the game is running.
 *
 * Code keeps the defaults (below). The panel stores its changes in `live_config`, one JSON
 * document per section; at startup and after every save they are merged over the defaults
 * into LIVE. Game code reads LIVE.* at the moment it needs a value, so a change takes effect
 * at once, for every platform, without an app update.
 *
 * This file has no Nest imports so plain rule files (energy.ts, progression.ts …) can use it.
 */
import { COIN_PACKAGES, GEM_PACKAGES, GOLD_OFFERS } from '../shop/coin-packages';
import { BUNDLES, BundleDef } from '../shop/bundles';
import { DAILY_REWARDS, QUEST_POOLS, Period, QuestDef } from '../rewards/reward-rules';

export interface PackageDef {
  id: string;
  name: string;
  /** coins (coin packages) or gems (gem packages) */
  amount: number;
  bonus: number;
  priceCents: number;
  badge?: string;
  /** Picture shown on the card (an uploaded image URL); empty = the built-in art. */
  image?: string;
  active: boolean;
}

export interface GoldOfferDef {
  id: string;
  name: string;
  coins: number;
  gems: number;
  badge?: string;
  image?: string;
  active: boolean;
}

/** Text in several languages: {"tr": "...", "en": "..."}. */
export type LocalText = Record<string, string>;

export interface LanguageDef {
  id: string;
  /** The language's own name (Português). */
  label: string;
  /** English name (Portuguese). */
  english: string;
  /** For number/date formatting (pt-BR). */
  locale: string;
  /** Right-to-left script (Arabic, Hebrew). */
  rtl?: boolean;
}

/**
 * How long a kind of bell notification stays:
 *  days    – deleted this many days after the player read it (unread ones stay)
 *  forever – never deleted
 *  until   – stays until its condition is met (e-mail confirmed, joined a clan, campaign over)
 *  off     – not shown at all
 */
export type NoteKeep = 'days' | 'forever' | 'until' | 'off';
export interface NoteRule {
  keep: NoteKeep;
  days: number;
}
/** Which choices make sense for each kind (the panel offers only these). */
export const NOTE_KEEP_CHOICES: Record<string, NoteKeep[]> = {
  email: ['until', 'off'],
  clan_unlock: ['until', 'days', 'forever', 'off'],
  gift: ['days', 'forever'],
  admin: ['days', 'forever'],
  campaign: ['until', 'days'],
};

export const GAME_IDS_ALL = ['jigsaw', 'sudoku', 'memory'] as const;
export const MODE_IDS_ALL = ['bots', 'quick', 'ranked', 'duel', 'royale', 'private', 'daily', 'rush', 'dailyChallenge'] as const;
export const PLATFORMS = ['web', 'android', 'ios', 'steam'] as const;
export type Platform = (typeof PLATFORMS)[number];

function defaults() {
  return {
    economy: {
      /** Gold every new account starts with. */
      signupCoins: 100,
      energyMax: 5,
      energyRegenMinutes: 120,
      /** Bought energy may stack above the max up to this. */
      energyHardCap: 50,
      energyOffers: {
        coins: { energy: 1, coins: 120 },
        gems: { energy: 5, gems: 10 },
      },
      /** 7-day login reward track (gold). */
      dailyRewards: [...DAILY_REWARDS],
      /** Match rewards in percent of the formula (100 = normal). Campaign boosts come on top. */
      matchCoinPct: 100,
      matchXpPct: 100,
      /** Premium season pass, in gems (bought with gold it paid for itself). */
      passPremiumGems: 80,
      passXpPerTier: 150,
      /** End-of-season league reward per tier. */
      seasonEndCoins: { Bronz: 50, Gümüş: 100, Altın: 200, Platin: 350, Elmas: 500 } as Record<string, number>,
      /** Gems for finishing all 3 weekly quests, and on day 7 of the login streak. */
      weeklyQuestGems: 5,
      dailyDay7Gems: 2,
      /** Ranked quests show up only when this many ranked matches were played in the last 7 days. */
      rankedQuestMin: 30,
      /** Weekly tournament (Saturday royale points): gems for the top 3, gold for 4-10. */
      tournamentGems: [50, 30, 20],
      tournamentCoins: 150,
      /** Sabotage energy cost in duels. */
      attackCost: 6,
      /** Invite link: gift for the new player at sign-up; the inviter is paid once the friend reaches `level`. */
      referral: { inviteeCoins: 50, inviterCoins: 300, inviterGems: 5, level: 5, maxRewards: 20 },
    },
    store: {
      coinPackages: COIN_PACKAGES.map((p): PackageDef => ({ id: p.id, name: p.name, amount: p.coins, bonus: p.bonus, priceCents: p.priceCents, badge: p.badge, active: true })),
      gemPackages: GEM_PACKAGES.map((p): PackageDef => ({ id: p.id, name: p.name, amount: p.gems, bonus: p.bonus, priceCents: p.priceCents, badge: p.badge, active: true })),
      goldOffers: GOLD_OFFERS.map((o): GoldOfferDef => ({ ...o, active: true })),
      /** Item bundles sold for gems only (market "Kampanyalar"). */
      bundles: structuredClone(BUNDLES) as BundleDef[],
    },
    quests: structuredClone(QUEST_POOLS) as Record<Period, QuestDef[]>,
    flags: {
      maintenance: { on: false, message: { tr: 'Oyun kısa bir bakımda. Birazdan geri döneceğiz!', en: 'The game is under short maintenance. Back soon!' } as LocalText },
      /** Builds older than this must update (store builds); "0" = no minimum. */
      minVersion: { web: '0', android: '0', ios: '0', steam: '0' } as Record<Platform, string>,
      storeUrls: { android: '', ios: '', steam: '' } as Record<Exclude<Platform, 'web'>, string>,
      /** Games that can be played (hidden = shown as "soon"). */
      games: { jigsaw: true, sudoku: true, memory: true } as Record<string, boolean>,
      /** Ways to play that are open. */
      modes: Object.fromEntries(MODE_IDS_ALL.map((m) => [m, true])) as Record<string, boolean>,
      market: true,
      registration: true,
    },
    /** Icon name (src/assets/icons) or asset path → uploaded image URL that replaces it. */
    icons: {} as Record<string, string>,
    /** Bell notifications: how long each kind stays (see NoteRule). */
    notifications: {
      rules: {
        /** "Add / confirm your e-mail" reminder: until the address is confirmed. */
        email: { keep: 'until', days: 0 },
        /** "Clans unlocked": until the player is in a clan. */
        clan_unlock: { keep: 'until', days: 14 },
        /** A friend's gift. */
        gift: { keep: 'days', days: 7 },
        /** Sent from the panel (its own "last day" still applies). */
        admin: { keep: 'days', days: 30 },
        /** Running campaign: until it ends. */
        campaign: { keep: 'until', days: 7 },
      } as Record<string, NoteRule>,
    },
    languages: {
      /** Languages added from the panel (texts come entirely from `translations`). */
      extra: [] as LanguageDef[],
      /** Built-in languages hidden from the language picker. */
      disabled: [] as string[],
      /** Language for players who have not picked one. */
      fallback: 'tr',
    },
  };
}

export type LiveState = ReturnType<typeof defaults>;
export type LiveSection = keyof LiveState;
export const LIVE_SECTIONS = Object.keys(defaults()) as LiveSection[];

/** The live values. Mutated in place (never replaced), so every importer sees changes. */
export const LIVE: LiveState = defaults();

export function liveDefaults(): LiveState {
  return defaults();
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Stored values over defaults. Objects merge key by key (a new setting added in code
 * gets its default), arrays and plain values are replaced. Values of the wrong type are ignored.
 */
export function mergeOver<T>(base: T, stored: unknown): T {
  if (stored === undefined || stored === null) return base;
  if (Array.isArray(base)) return (Array.isArray(stored) ? stored : base) as T;
  if (isObj(base)) {
    if (!isObj(stored)) return base;
    const out: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(stored)) out[k] = k in base ? mergeOver((base as Record<string, unknown>)[k], v) : v;
    return out as T;
  }
  if (typeof base === typeof stored) return stored as T;
  return base;
}

/** Puts one section's stored value live. */
export function applySection(section: LiveSection, stored: unknown): void {
  (LIVE as Record<string, unknown>)[section] = mergeOver(defaults()[section], stored);
}

// ------------------------------------------------------------ campaigns (kept here so rule files can ask)

export interface LiveCampaign {
  id: number;
  name: string;
  kind: 'banner' | 'popup' | 'sale' | 'boost';
  title: LocalText;
  body: LocalText;
  imageUrl: string | null;
  ctaRoute: string | null;
  ctaLabel: LocalText;
  startsAt: number;
  endsAt: number;
  active: boolean;
  priority: number;
  discountPct: number;
  bonusPct: number;
  boostPct: number;
  targets: string[];
}

let campaigns: LiveCampaign[] = [];

export function setCampaigns(list: LiveCampaign[]): void {
  campaigns = list;
}

/** Campaigns running right now, most important first. */
export function runningCampaigns(now = Date.now()): LiveCampaign[] {
  return campaigns.filter((c) => c.active && c.startsAt <= now && now < c.endsAt).sort((a, b) => b.priority - a.priority);
}

/**
 * Does a target list match this thing? Targets: "*" (everything), an exact id,
 * "items:*", "items:<type>" (avatar, frame, table, emote), "packages:*", "coins:*", "gems:*".
 */
function matches(targets: string[], kind: 'item' | 'package', id: string, type?: string): boolean {
  if (!targets.length) return false;
  return targets.some((t) =>
    t === '*' ||
    t === id ||
    (kind === 'item' && (t === 'items:*' || t === `items:${type}`)) ||
    (kind === 'package' && (t === 'packages:*' || (t === 'coins:*' && id.startsWith('coins-')) || (t === 'gems:*' && id.startsWith('gems-')))),
  );
}

/** Biggest running item discount (percent) for an item. */
export function itemDiscountPct(itemId: string, type: string, now = Date.now()): number {
  let best = 0;
  for (const c of runningCampaigns(now)) {
    if (c.kind === 'sale' && c.discountPct > 0 && matches(c.targets, 'item', itemId, type)) best = Math.max(best, c.discountPct);
  }
  return Math.min(90, best);
}

/** Price after the running discount (never below 1 for a priced item). */
export function discounted(price: number, pct: number): number {
  if (!price || !pct) return price;
  return Math.max(1, Math.round((price * (100 - pct)) / 100));
}

/** Biggest running extra-currency bonus (percent) on a real-money package. */
export function packageBonusPct(packageId: string, now = Date.now()): number {
  let best = 0;
  for (const c of runningCampaigns(now)) {
    if (c.kind === 'sale' && c.bonusPct > 0 && matches(c.targets, 'package', packageId)) best = Math.max(best, c.bonusPct);
  }
  return Math.min(500, best);
}

/** Match reward multiplier (percent) from running boost campaigns, 100 = none. */
export function boostPct(now = Date.now()): number {
  let best = 100;
  for (const c of runningCampaigns(now)) if (c.kind === 'boost') best = Math.max(best, c.boostPct);
  return Math.min(500, best);
}

// ------------------------------------------------------------ gates

/**
 * Why a game/mode cannot be played right now (null = open). Messages are Turkish like
 * every server message; the client translates them (strings/errors.ts).
 */
export function closedReason(game: string | null, mode: string | null): string | null {
  if (LIVE.flags.maintenance.on) return 'Oyun şu an bakımda. Lütfen biraz sonra tekrar dene.';
  if (game && LIVE.flags.games[game] === false) return 'Bu oyun şu an kapalı.';
  if (mode && LIVE.flags.modes[mode] === false) return 'Bu mod şu an kapalı.';
  return null;
}

/** Banned accounts (loaded at startup, updated by the panel): every request from them is refused. */
export const BANNED = new Set<number>();
