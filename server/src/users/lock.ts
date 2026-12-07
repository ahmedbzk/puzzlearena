import { Prisma } from '@prisma/client';

/**
 * Locks the player's row until the transaction ends. Read-then-write updates (energy,
 * warm-up tickets) take this first, so parallel requests run one after another instead of
 * all reading the same old value.
 */
export async function lockUser(tx: Prisma.TransactionClient, userId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
}
