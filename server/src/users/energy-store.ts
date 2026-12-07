import { Prisma } from '@prisma/client';
import { spendEnergy } from './energy';
import { lockUser } from './lock';

/** Spends one energy (if any). Returns true when the match will pay XP and gold. */
export async function takeEnergy(tx: Prisma.TransactionClient, userId: number, now: Date): Promise<boolean> {
  await lockUser(tx, userId);
  const u = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { energy: true, energyAt: true, energyDay: true } });
  const spent = spendEnergy({ energy: u.energy, at: u.energyAt, day: u.energyDay }, now);
  await tx.user.update({ where: { id: userId }, data: { energy: spent.state.energy, energyAt: spent.state.at, energyDay: spent.state.day } });
  return spent.rewarded;
}
