/**
 * Ranked matchmaking window: players within ±RANK_GAP_START points meet at once, the window
 * grows by RANK_GAP_GROW points per second of waiting up to RANK_GAP_MAX, and after
 * RANK_GAP_ANY_MS anyone goes (the player base is small; nobody should wait forever).
 */
export const RANK_GAP_START = 150;
export const RANK_GAP_GROW = 15;
export const RANK_GAP_MAX = 600;
export const RANK_GAP_ANY_MS = 60_000;

export function rankGap(waitedMs: number): number {
  if (waitedMs >= RANK_GAP_ANY_MS) return Infinity;
  return Math.min(RANK_GAP_MAX, RANK_GAP_START + (RANK_GAP_GROW * waitedMs) / 1000);
}

/**
 * Splits one queue into the groups that can start now. Oldest waiter first: it takes the
 * players closest to its rating that both sides accept (each one's window from its own wait).
 * A group starts when full, or when its oldest player waited `waitMs` and it has `minHumans`.
 * Without ratings (unranked queues) everyone is compatible, so this is plain first-come order.
 */
export function formGroups<T extends { joinedAt: number; rating?: number }>(
  waiting: T[],
  now: number,
  players: number,
  minHumans: number,
  waitMs: number,
): T[][] {
  const left = [...waiting].sort((a, b) => a.joinedAt - b.joinedAt);
  const groups: T[][] = [];
  const fits = (a: T, b: T) => {
    if (a.rating === undefined || b.rating === undefined) return true;
    const gap = Math.min(rankGap(now - a.joinedAt), rankGap(now - b.joinedAt));
    return Math.abs(a.rating - b.rating) <= gap;
  };
  while (left.length) {
    const anchor = left[0];
    const others = left
      .slice(1)
      .filter((w) => fits(anchor, w))
      .sort((a, b) => Math.abs((a.rating ?? 0) - (anchor.rating ?? 0)) - Math.abs((b.rating ?? 0) - (anchor.rating ?? 0)) || a.joinedAt - b.joinedAt);
    // Everyone in a group must fit everyone else, not only the anchor.
    const group: T[] = [anchor];
    for (const w of others) {
      if (group.length >= players) break;
      if (group.every((g) => fits(g, w))) group.push(w);
    }
    const ready = group.length >= players || (now - anchor.joinedAt >= waitMs && group.length >= minHumans);
    if (ready) {
      groups.push(group);
      for (const g of group) left.splice(left.indexOf(g), 1);
    } else {
      left.shift();
    }
  }
  return groups;
}
