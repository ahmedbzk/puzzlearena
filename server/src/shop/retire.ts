import { PrismaClient } from '@prisma/client';
import { defaultAvatar, starterFrameId, STARTER_FRAME_ID } from './catalog';

/**
 * Takes items out of the game for good: owners lose them, worn ones fall back to the
 * starter frame / first free avatar (or none for tables). The rows stay as
 * managed = 'deleted' (inactive) so logs and old mails still resolve and the code
 * catalogue never brings them back. Returns how many owned copies were removed.
 */
export async function retireItems(prisma: PrismaClient, ids: string[], opts: { refund?: string[] } = {}): Promise<{ ids: string[]; owned: number; refunded: number }> {
  const items = await prisma.item.findMany({ where: { id: { in: ids }, managed: { not: 'deleted' } } });
  if (!items.length) return { ids: [], owned: 0, refunded: 0 };
  const found = items.map((i) => i.id);
  const avatars = items.filter((i) => i.type === 'avatar').map((i) => i.value);
  const fallbackFrame = found.includes(STARTER_FRAME_ID) ? null : await starterFrameId(prisma);
  const fallbackAvatar = await defaultAvatar(prisma, found);
  const refundIds = found.filter((id) => opts.refund?.includes(id));
  let refunded = 0;
  const owned = await prisma.$transaction(async (tx) => {
    // Bought items taken away: the owner gets back exactly what they paid, in what they paid it in.
    if (refundIds.length) {
      const paid = await tx.userItem.findMany({ where: { itemId: { in: refundIds }, pricePaid: { gt: 0 } } });
      for (const p of paid) {
        await tx.user.update({ where: { id: p.userId }, data: p.currency === 'gems' ? { gems: { increment: p.pricePaid } } : { coins: { increment: p.pricePaid } } });
        refunded++;
      }
    }
    const removed = await tx.userItem.deleteMany({ where: { itemId: { in: found } } });
    await tx.user.updateMany({ where: { frameItemId: { in: found } }, data: { frameItemId: fallbackFrame } });
    await tx.user.updateMany({ where: { tableItemId: { in: found } }, data: { tableItemId: null } });
    const gone = avatars.filter((v) => v !== fallbackAvatar);
    if (gone.length) await tx.user.updateMany({ where: { avatar: { in: gone } }, data: { avatar: fallbackAvatar } });
    await tx.item.updateMany({ where: { id: { in: found } }, data: { active: false, managed: 'deleted' } });
    return removed.count;
  });
  return { ids: found, owned, refunded };
}
