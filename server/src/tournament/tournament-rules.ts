/** The Saturday tournament is paused for now: no board, no rewards. Set true to bring it back. */
export const TOURNAMENT_ENABLED = false;

import { DAY_MS, localDate, toInstant } from '../common/time';

/** Points for a place in one Saturday royale (with at least one other real player). */
export function placementPoints(placement: number): number {
  if (placement === 1) return 10;
  if (placement === 2) return 6;
  if (placement === 3) return 4;
  return 1;
}

/** Saturday = 6 (UTC day of the local date). */
const SATURDAY = 6;

/**
 * The tournament around `now` (Turkey time): today if it is Saturday, otherwise the next one.
 * `last` is the Saturday before that one, whose results are final.
 */
export function tournamentWindow(now = new Date()) {
  const today = localDate(now);
  const ahead = (SATURDAY - today.getUTCDay() + 7) % 7;
  const day = new Date(today.getTime() + ahead * DAY_MS);
  const last = new Date(day.getTime() - 7 * DAY_MS);
  return {
    day: day.toISOString().slice(0, 10),
    live: ahead === 0,
    startsAt: toInstant(day),
    endsAt: toInstant(new Date(day.getTime() + DAY_MS)),
    last: last.toISOString().slice(0, 10),
    lastStart: toInstant(last),
    lastEnd: toInstant(new Date(last.getTime() + DAY_MS)),
  };
}
