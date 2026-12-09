import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export type CoinReason = 'signup' | 'match' | 'daily' | 'quest' | 'coin_purchase' | 'item_purchase' | 'opening_balance' | 'season_pass' | 'season_reward' | 'season_end' | 'gem_exchange' | 'energy_purchase' | 'daily_challenge' | 'admin' | 'refund' | 'referral' | 'achievement' | 'mail' | 'gift' | 'tournament' | 'clan';

/**
 * The only way coins should change: updates the balance and writes a
 * coin_transactions row with the balance right after it, in the same DB transaction.
 * Spending (negative amount) never lets the balance go below zero.
 */
export async function applyCoins(
  tx: Prisma.TransactionClient,
  userId: number,
  amount: number,
  reason: CoinReason,
  refId?: string | number | null,
  note?: string,
): Promise<number> {
  if (amount < 0) {
    const paid = await tx.user.updateMany({
      // A refund may leave a debt (negative balance) when the player already spent it: they can't
      // spend again until it is earned back. Every other spend stops at zero.
      where: reason === 'refund' ? { id: userId } : { id: userId, coins: { gte: -amount } },
      data: { coins: { increment: amount } },
    });
    if (paid.count === 0) throw new BadRequestException('Yeterli altının yok.');
  } else if (amount > 0) {
    await tx.user.update({ where: { id: userId }, data: { coins: { increment: amount } } });
  }
  const { coins } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { coins: true } });
  await tx.coinTransaction.create({
    data: {
      userId,
      amount,
      balanceAfter: coins,
      reason,
      refId: refId === undefined || refId === null ? null : String(refId),
      note: note?.slice(0, 160) ?? null,
    },
  });
  return coins;
}
