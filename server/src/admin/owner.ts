import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { reservedNames } from '../auth/auth.service';
import { AdminUser } from './admin.guard';

/**
 * Main admin (ana yönetici): the accounts in ADMIN_USERNAMES (.env). Only they can hand out or
 * take back admin rights, and no other admin can touch their accounts or another admin's.
 */
export function isOwnerName(username: string): boolean {
  return reservedNames().includes(username.trim().toLowerCase());
}

/** Throws unless this admin may change the target account (balances, items, ban, password, role). */
export async function assertCanManage(prisma: PrismaService, admin: AdminUser, targetId: number): Promise<void> {
  const t = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, username: true, role: true } });
  if (!t) throw new NotFoundException('Kullanıcı bulunamadı.');
  if (admin.owner || t.id === admin.id) return;
  if (isOwnerName(t.username)) throw new ForbiddenException('Ana yöneticinin hesabında değişiklik yapamazsın.');
  if (t.role === 'admin') throw new ForbiddenException('Başka bir yöneticinin hesabını sadece ana yönetici değiştirebilir.');
}
