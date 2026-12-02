import { Prisma } from '@prisma/client';
import { localMonthKey } from '../common/time';

/** Current season key ("2026-12"): one season per calendar month, Turkey time. */
export function currentSeasonKey(now = new Date()): string {
  return localMonthKey(now);
}

/**
 * Adds season-pass XP inside the caller's transaction.
 * Every XP the account earns (matches, quests) also counts for the season pass.
 */
export async function addSeasonXp(tx: Prisma.TransactionClient, userId: number, xp: number, now = new Date()): Promise<void> {
  if (xp <= 0) return;
  const seasonKey = currentSeasonKey(now);
  await tx.seasonProgress.upsert({
    where: { userId_seasonKey: { userId, seasonKey } },
    create: { userId, seasonKey, xp },
    update: { xp: { increment: xp } },
  });
}
