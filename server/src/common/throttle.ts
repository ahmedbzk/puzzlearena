import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash } from 'crypto';

/**
 * Request limits (anti-spam, anti double-spend scripts). Signed-in requests are counted per
 * token, so players behind the same mobile/school network don't share a limit; anonymous
 * ones per IP (behind Caddy, see 'trust proxy' in main.ts). Socket events are not limited here.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    return super.canActivate(context);
  }

  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const auth = req.headers?.authorization as string | undefined;
    if (auth) return 'u:' + createHash('sha1').update(auth).digest('hex');
    return 'ip:' + (req.ips?.length ? req.ips[0] : req.ip);
  }
}

/** Per-route limits for actions that move currency or create accounts. */
export const LIMIT = {
  register: { default: { limit: 5, ttl: 10 * 60_000 } },
  recover: { default: { limit: 8, ttl: 10 * 60_000 } },
  report: { default: { limit: 10, ttl: 60_000 } },
  login: { default: { limit: 15, ttl: 60_000 } },
  spend: { default: { limit: 20, ttl: 60_000 } },
  claim: { default: { limit: 30, ttl: 60_000 } },
  /** Memory cards turned up one by one (a fast player flips ~2 a second). */
  flip: { default: { limit: 240, ttl: 60_000 } },
};
