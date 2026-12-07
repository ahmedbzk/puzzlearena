import { PrismaClient } from '@prisma/client';

type Db = Pick<PrismaClient, 'userBlock' | '$queryRaw'>;

/** True when either player blocked the other: no friend requests or invites between them. */
export async function blockedBetween(prisma: Db, a: number, b: number): Promise<boolean> {
  const row = await prisma.userBlock.findFirst({
    where: { OR: [{ userId: a, blockedId: b }, { userId: b, blockedId: a }] },
    select: { userId: true },
  });
  return !!row;
}

/**
 * Mail the player hasn't opened yet: personal mail plus broadcasts sent after they signed up,
 * not expired and not deleted.
 */
export async function unreadMailCount(prisma: Db, userId: number): Promise<number> {
  const [row] = await prisma.$queryRaw<{ c: bigint }[]>`
    SELECT COUNT(*) AS c
    FROM inbox_messages m
    JOIN users u ON u.id = ${userId}
    LEFT JOIN inbox_states s ON s.message_id = m.id AND s.user_id = ${userId}
    WHERE (m.user_id = ${userId} OR (m.user_id IS NULL AND m.created_at >= u.created_at))
      AND (m.expires_at IS NULL OR m.expires_at > NOW(3))
      AND s.read_at IS NULL AND s.deleted_at IS NULL
  `;
  return Number(row?.c ?? 0);
}
