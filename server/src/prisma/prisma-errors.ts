import { Prisma } from '@prisma/client';

/** A unique index rejected the write (e.g. the same reward claimed twice at once). */
export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

/** Two transactions touched the same rows at once and the database rolled one back. */
export function isWriteConflict(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2034';
}
