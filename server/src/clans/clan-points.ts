import { Prisma } from '@prisma/client';
import { periodWindow } from '../rewards/rewards.module';

const WEEK_MS = 7 * 24 * 3600_000;

/** "2026-W50" for this week (Turkey time, Monday to Sunday), or for a week back. */
export function clanWeek(weeksAgo = 0, now = new Date()): { key: string; end: Date } {
  const w = periodWindow('weekly', new Date(now.getTime() - weeksAgo * WEEK_MS));
  return { key: w.key, end: w.end };
}

/** A member's match XP also counts for their clan this week (inside the match's transaction). */
export async function addClanPoints(tx: Prisma.TransactionClient, userId: number, xp: number): Promise<void> {
  if (xp <= 0) return;
  const member = await tx.clanMember.findUnique({ where: { userId }, select: { clanId: true } });
  if (!member) return;
  const week = clanWeek().key;
  await tx.clanWeekPoint.upsert({
    where: { clanId_userId_week: { clanId: member.clanId, userId, week } },
    create: { clanId: member.clanId, userId, week, points: xp },
    update: { points: { increment: xp } },
  });
}
