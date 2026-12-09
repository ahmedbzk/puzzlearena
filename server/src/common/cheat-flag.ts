import { PrismaService } from '../prisma/prisma.service';

/** At most one flag per player and kind in this window (a cheat sends many fast links). */
const WINDOW_MS = 10 * 60_000;
const last = new Map<string, number>();

/**
 * Notes something the server refused as impossible (too fast, a missing proof) for the
 * admin panel. Never throws and never blocks the request.
 */
export function flagCheat(prisma: PrismaService, userId: number | null, kind: 'speed' | 'daily_proof' | 'daily_time' | 'match_proof', detail?: string): void {
  if (!userId) return;
  const key = userId + ':' + kind;
  const now = Date.now();
  if ((last.get(key) ?? 0) > now - WINDOW_MS) return;
  if (last.size > 5000) last.clear();
  last.set(key, now);
  prisma.cheatFlag.create({ data: { userId, kind, detail: detail?.slice(0, 200) ?? null } }).catch(() => undefined);
}
