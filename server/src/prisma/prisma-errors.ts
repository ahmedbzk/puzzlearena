import { Prisma } from '@prisma/client';

/** A unique index rejected the write (e.g. the same reward claimed twice at once). */
export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}
