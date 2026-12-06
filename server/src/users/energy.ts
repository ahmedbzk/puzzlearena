/**
 * Energy (⚡ "oyun hakkı"): every rewarded match costs 1 energy.
 *
 * - Up to ENERGY_MAX; +1 every ENERGY_REGEN_MS while below the max.
 * - At Turkey midnight it tops up to ENERGY_MAX (never takes bought extra away).
 * - With 0 energy you can still play, but the match is practice: no XP, no gold.
 *   This caps what any player (or a forged bot result) can earn per day.
 * - More energy: +1 for gold (priced above the best gold a single match pays, so it
 *   can't be turned into a gold loop) or +5 for gems (may go above the max).
 *
 * Pure functions only, so they are easy to test (see energy.spec.ts).
 */
export const ENERGY_MAX = 5;
export const ENERGY_REGEN_MS = 2 * 60 * 60 * 1000;
/** Bought energy may stack above the max up to this. */
export const ENERGY_HARD_CAP = 50;

export const ENERGY_OFFERS = {
  coins: { id: 'coins', energy: 1, coins: 120, gems: 0 },
  gems: { id: 'gems', energy: 5, coins: 0, gems: 10 },
} as const;
export type EnergyOfferId = keyof typeof ENERGY_OFFERS;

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
  const today = trDay(now);
  if (day !== today) {
    if (energy < ENERGY_MAX) {
      energy = ENERGY_MAX;
      at = now;
    }
    day = today;
  }
  if (energy >= ENERGY_MAX) return { energy, at, day };
  const gained = Math.floor((now.getTime() - at.getTime()) / ENERGY_REGEN_MS);
  if (gained <= 0) return { energy, at, day };
  const next = Math.min(ENERGY_MAX, energy + gained);
  return {
    energy: next,
    at: next >= ENERGY_MAX ? now : new Date(at.getTime() + gained * ENERGY_REGEN_MS),
    day,
  };
}

/** Uses one energy if there is any. `rewarded` = the match pays XP and gold. */
export function spendEnergy(s: EnergyState, now: Date): { state: EnergyState; rewarded: boolean } {
  const cur = settleEnergy(s, now);
  if (cur.energy <= 0) return { state: cur, rewarded: false };
  // Coming down from full: the 2-hour timer starts now.
  const at = cur.energy >= ENERGY_MAX ? now : cur.at;
  return { state: { energy: cur.energy - 1, at, day: cur.day }, rewarded: true };
}

/** Adds bought energy (may go above the max, up to the hard cap). */
export function addEnergy(s: EnergyState, amount: number, now: Date): EnergyState {
  const cur = settleEnergy(s, now);
  return { ...cur, energy: Math.min(ENERGY_HARD_CAP, cur.energy + amount) };
}

/** What the client shows: current, max, when the next +1 and the daily top-up come. */
export function energyView(s: EnergyState, now: Date) {
  const cur = settleEnergy(s, now);
  return {
    current: cur.energy,
    max: ENERGY_MAX,
    nextAt: cur.energy < ENERGY_MAX ? cur.at.getTime() + ENERGY_REGEN_MS : null,
    resetAt: nextTrMidnight(now).getTime(),
    offers: Object.values(ENERGY_OFFERS),
  };
}
