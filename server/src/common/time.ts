/** Calendar helpers in Turkey time (UTC+3, no daylight saving). */

export const TZ_OFFSET_MS = 3 * 3600_000;
export const DAY_MS = 86_400_000;

/** Local (Turkey) calendar date as a UTC-midnight Date, for easy arithmetic. */
export function localDate(now = new Date()): Date {
  const d = new Date(now.getTime() + TZ_OFFSET_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Turn a local midnight back into the real UTC instant. */
export function toInstant(localMidnight: Date): Date {
  return new Date(localMidnight.getTime() - TZ_OFFSET_MS);
}

/** "2026-11-30" in Turkey time. */
export function localDayKey(now = new Date()): string {
  return localDate(now).toISOString().slice(0, 10);
}

/** "2026-11" in Turkey time — also the season key (one season = one calendar month). */
export function localMonthKey(now = new Date()): string {
  return localDate(now).toISOString().slice(0, 7);
}

/** Start/end instants of the local month containing `now`. */
export function monthWindow(now = new Date()): { key: string; start: Date; end: Date } {
  const today = localDate(now);
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  return { key: first.toISOString().slice(0, 7), start: toInstant(first), end: toInstant(next) };
}

/** Start of the next local day. */
export function nextLocalMidnight(now = new Date()): Date {
  return toInstant(new Date(localDate(now).getTime() + DAY_MS));
}

/** The month key before `key` ("2026-01" → "2025-12"). */
export function previousMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}
