import { createHash } from 'crypto';

/**
 * A salted one-way hash of a client IP. Only used to tell whether two accounts were made
 * on the same network (invite rewards can't be farmed with one's own second account);
 * the address itself is never stored.
 */
export function ipHash(ip: string | null | undefined): string | null {
  if (!ip || ip === 'unknown') return null;
  const salt = process.env.IP_HASH_SALT ?? process.env.JWT_SECRET ?? 'puzzlearena';
  return createHash('sha256').update(salt + '|' + ip.replace(/^::ffff:/, '')).digest('hex').slice(0, 40);
}
