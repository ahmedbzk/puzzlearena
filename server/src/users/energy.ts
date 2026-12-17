import { LIVE, boostPct } from '../live/live-config';
/**
 * Energy (⚡ "oyun hakkı"): every rewarded match costs 1 energy.
 *
 * - Up to ENERGY_MAX; +1 every ENERGY_REGEN_MS while below the max.
 * - At Turkey midnight it tops up to ENERGY_MAX.
 * - With 0 energy you can still play, but the match is practice: no XP, no gold.
 *   This caps what any player (or a forged bot result) can earn per day.
 * - More energy: +1 for gold (priced above the best gold a single match pays, so it
 *   can't be turned into a gold loop) or +5 for gems. Nothing ever goes above the max
 *   (bought, gifted or mailed energy included).
 *
 * Pure functions only, so they are easy to test (see energy.spec.ts).
 */
export const ENERGY_MAX = 5;
export const ENERGY_REGEN_MS = 2 * 60 * 60 * 1000;
/** Kept for the admin panel's old setting; energy never goes above ENERGY_MAX now. */
export const ENERGY_HARD_CAP = 50;

export const ENERGY_OFFERS = {
  coins: { id: 'coins', energy: 1, coins: 120, gems: 0 },
  gems: { id: 'gems', energy: 5, coins: 0, gems: 10 },
} as const;
export type EnergyOfferId = keyof typeof ENERGY_OFFERS;

/*
 * The constants above are the code defaults (and what the tests check). The running game
 * reads LIVE.economy, which the admin panel can change (live/live-config.ts).
 */
const regenMs = () => Math.max(1, LIVE.economy.energyRegenMinutes) * 60_000;

/** Energy offers as currently priced in the panel. */
export function energyOffers(): Record<EnergyOfferId, { id: EnergyOfferId; energy: number; coins: number; gems: number }> {
  const o = LIVE.economy.energyOffers;
  return {
    // Gold price follows the match gold multipliers: with a boost running, bought energy must
    // still cost more than the matches it pays for (no endless gold loop).
    coins: { id: 'coins', energy: o.coins.energy, coins: Math.round(o.coins.coins * Math.max(1, (LIVE.economy.matchCoinPct * boostPct()) / 10_000)), gems: 0 },
    gems: { id: 'gems', energy: o.gems.energy, coins: 0, gems: o.gems.gems },
  };
}

export interface EnergyState {
  energy: number;
  /** Regeneration is counted from here. */
  at: Date;
  /** Turkey-time day (YYYY-MM-DD) of the last daily top-up. */
  day: string;
}

const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

/** YYYY-MM-DD in Turkey time (UTC+3, no daylight saving). */
export function trDay(d: Date): string {
  return new Date(d.getTime() + TR_OFFSET_MS).toISOString().slice(0, 10);
}

/** Next Turkey midnight after `d`. */
export function nextTrMidnight(d: Date): Date {
  const local = new Date(d.getTime() + TR_OFFSET_MS);
  local.setUTCHours(24, 0, 0, 0);
  return new Date(local.getTime() - TR_OFFSET_MS);
}

/** Applies the daily top-up and regeneration up to `now`. */
export function settleEnergy(s: EnergyState, now: Date): EnergyState {
  let { energy, at, day } = s;
  // Older accounts may hold bought extra from before the hard limit: trim it.
  if (energy > LIVE.economy.energyMax) energy = LIVE.economy.energyMax;
  const today = trDay(now);
  if (day !== today) {
    if (energy < LIVE.economy.energyMax) {
      energy = LIVE.economy.energyMax;
      at = now;
    }
    day = today;
  }
  if (energy >= LIVE.economy.energyMax) return { energy, at, day };
  const gained = Math.floor((now.getTime() - at.getTime()) / regenMs());
  if (gained <= 0) return { energy, at, day };
  const next = Math.min(LIVE.economy.energyMax, energy + gained);
  return {
    energy: next,
    at: next >= LIVE.economy.energyMax ? now : new Date(at.getTime() + gained * regenMs()),
    day,
  };
}

/** Uses one energy if there is any. `rewarded` = the match pays XP and gold. */
export function spendEnergy(s: EnergyState, now: Date): { state: EnergyState; rewarded: boolean } {
  const cur = settleEnergy(s, now);
  if (cur.energy <= 0) return { state: cur, rewarded: false };
  // Coming down from full: the 2-hour timer starts now.
  const at = cur.energy >= LIVE.economy.energyMax ? now : cur.at;
  return { state: { energy: cur.energy - 1, at, day: cur.day }, rewarded: true };
}

/** Adds bought or gifted energy; never above the max (the rest is lost). */
export function addEnergy(s: EnergyState, amount: number, now: Date): EnergyState {
  const cur = settleEnergy(s, now);
  const energy = Math.min(LIVE.economy.energyMax, cur.energy + amount);
  // Full now: the regeneration timer has nothing to count.
  return { ...cur, energy, at: energy >= LIVE.economy.energyMax ? now : cur.at };
}

/** What the client shows: current, max, when the next +1 and the daily top-up come. */
export function energyView(s: EnergyState, now: Date) {
  const cur = settleEnergy(s, now);
  return {
    current: cur.energy,
    max: LIVE.economy.energyMax,
    nextAt: cur.energy < LIVE.economy.energyMax ? cur.at.getTime() + regenMs() : null,
    /** When it is full again by waiting (for the phone's "energy full" notice), null when full. */
    fullAt: cur.energy < LIVE.economy.energyMax ? cur.at.getTime() + (LIVE.economy.energyMax - cur.energy) * regenMs() : null,
    resetAt: nextTrMidnight(now).getTime(),
    offers: Object.values(energyOffers()),
  };
}
