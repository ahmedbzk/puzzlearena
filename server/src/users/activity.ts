import { PrismaClient } from '@prisma/client';
import { trDay } from './energy';

/** "user:day" pairs already written today, so the heartbeat costs one insert per player per day. */
const seen = new Set<string>();
let seenDay = '';

/**
 * Marks the player active today (Turkey time). Feeds the panel's retention numbers.
 * Never throws: a failed write only loses one statistic.
 */
export async function markActive(prisma: Pick<PrismaClient, '$executeRaw'>, userId: number): Promise<void> {
  const day = trDay(new Date());
  if (day !== seenDay) {
    seen.clear();
    seenDay = day;
  }
  const key = `${userId}:${day}`;
  if (seen.has(key)) return;
  seen.add(key);
  try {
    await prisma.$executeRaw`INSERT IGNORE INTO user_activity (user_id, day) VALUES (${userId}, ${day})`;
  } catch {
    seen.delete(key);
  }
}
