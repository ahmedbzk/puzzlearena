import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type GemReason = 'gem_purchase' | 'item_purchase' | 'gold_exchange' | 'energy_purchase' | 'admin' | 'daily_challenge' | 'refund' | 'mail' | 'achievement' | 'referral' | 'gift' | 'quest' | 'daily' | 'tournament' | 'season_pass' | 'bundle_purchase';

/**
 * The only way gems should change: updates the balance and writes a gem_transactions
 * row with the balance right after it, in the same DB transaction (like applyCoins).
 * Spending never lets the balance go below zero, even with parallel requests.
 */
export async function applyGems(
  tx: Prisma.TransactionClient,
  userId: number,
  amount: number,
  reason: GemReason,
  refId?: string | number | null,
  note?: string,
): Promise<number> {
  if (amount < 0) {
    const paid = await tx.user.updateMany({
      // A refund may leave a debt (negative balance) when the player already spent it: they can't
      // spend again until it is earned back. Every other spend stops at zero.
      where: reason === 'refund' ? { id: userId } : { id: userId, gems: { gte: -amount } },
      data: { gems: { increment: amount } },
    });
    if (paid.count === 0) throw new BadRequestException('Yeterli elmasın yok.');
  } else if (amount > 0) {
    await tx.user.update({ where: { id: userId }, data: { gems: { increment: amount } } });
  }
  const { gems } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { gems: true } });
  await tx.gemTransaction.create({
    data: {
      userId,
      amount,
      balanceAfter: gems,
      reason,
      refId: refId === undefined || refId === null ? null : String(refId),
      note: note?.slice(0, 160) ?? null,
    },
  });
  return gems;
}
