import { LIVE } from '../live/live-config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { SessionService } from './session.service';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomInt } from 'crypto';
import { MailerService, maskEmail } from '../mail/mailer.service';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { defaultAvatar, starterFrameId } from '../shop/catalog';
import { applyCoins } from '../users/coin-ledger';
import { UsersService } from '../users/users.service';
import { EmailDto, ForgotDto, LoginDto, PasswordDto, RegisterDto, ResetDto } from './auth.dto';
import { SocialProfile, usernameBase } from './social';
import { markActive } from '../users/activity';
import { ipHash } from '../common/ip-hash';

type CodePurpose = 'verify' | 'reset';

/** E-mail codes: 6 digits, 15 minutes, 5 tries, one per minute, a few per day. */
const CODE_TTL_MS = 15 * 60_000;
const CODE_GAP_MS = 60_000;
const CODE_MAX_TRIES = 5;
const CODE_MAX_PER_DAY = 8;

const hashCode = (code: string) => createHash('sha256').update(code.trim()).digest('hex');

@Injectable()
export class AuthService {
  private log = new Logger('Auth');

  constructor(
    private prisma: PrismaService,
    private sessions: SessionService,
    private users: UsersService,
    private mailer: MailerService,
  ) {}

  // ------------------------------------------------------------ sign-up / sign-in

  async register(dto: RegisterDto, lang = 'tr', ip?: string) {
    if (!LIVE.flags.registration) throw new ForbiddenException('Yeni kayıtlar şu an kapalı.');
    // Names in ADMIN_USERNAMES are reserved: whoever registered one would be made admin at the next restart.
    if (reservedNames().includes(dto.username.trim().toLowerCase())) throw new BadRequestException('Bu kullanıcı adı alınamaz.');
    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findFirst({ where: { OR: [{ username: dto.username }, { email }] } });
    if (existing) {
      // Name matching is accent/case-insensitive in the DB, so decide by the e-mail instead.
      throw new ConflictException(existing.email === email ? 'Bu e-posta zaten kayıtlı.' : 'Bu kullanıcı adı alınmış.');
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.createUser({ username: dto.username, email, passwordHash, invite: dto.invite, ip });
    void markActive(this.prisma, user.id);
    // The confirmation code is sent right away; confirming is never required, only reminded.
    void this.sendCode(user.id, email, 'verify', lang).catch(() => undefined);
    return this.session(user);
  }

  private async createUser(data: { username: string; email: string | null; passwordHash: string | null; invite?: string; googleId?: string; facebookId?: string; verified?: boolean; ip?: string }) {
    try {
      return await this.insertUser(data);
    } catch (e) {
      // Two sign-ups with the same name at once: the unique index catches the second.
      if (isUniqueViolation(e)) throw new ConflictException('Bu kullanıcı adı veya e-posta alınmış.');
      throw e;
    }
  }

  private async insertUser(data: { username: string; email: string | null; passwordHash: string | null; invite?: string; googleId?: string; facebookId?: string; verified?: boolean; ip?: string }) {
    const code = data.invite?.trim().toUpperCase();
    const inviter = code ? await this.prisma.user.findUnique({ where: { inviteCode: code }, select: { id: true, bannedAt: true, signupIpHash: true, lastIpHash: true } }) : null;
    const referredById = inviter && !inviter.bannedAt ? inviter.id : null;
    const ipKey = ipHash(data.ip);
    // An invite from the same network is most likely the player's own second account: no gift.
    const sameNetwork = !!ipKey && !!inviter && (inviter.signupIpHash === ipKey || inviter.lastIpHash === ipKey);
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: data.username,
          email: data.email,
          passwordHash: data.passwordHash,
          googleId: data.googleId ?? null,
          facebookId: data.facebookId ?? null,
          emailVerifiedAt: data.verified ? new Date() : null,
          referredById,
          // Picked on the welcome screen right after sign-up.
          onboarded: false,
          avatar: await defaultAvatar(tx),
          frameItemId: await starterFrameId(tx),
          coins: 0,
          lastLoginAt: new Date(),
          signupIpHash: ipKey,
          lastIpHash: ipKey,
        },
      });
      await applyCoins(tx, created.id, LIVE.economy.signupCoins, 'signup', null, 'Hoş geldin hediyesi');
      if (referredById && !sameNetwork && LIVE.economy.referral.inviteeCoins > 0) {
        await applyCoins(tx, created.id, LIVE.economy.referral.inviteeCoins, 'referral', referredById, 'Davet hediyesi');
      }
      return tx.user.findUniqueOrThrow({ where: { id: created.id } });
    });
  }

  async login(dto: LoginDto, ip = 'unknown') {
    const login = dto.login.trim();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: login }, { email: login.toLowerCase() }] },
    });
    // Limits are per account (however the name/e-mail is spelled) and per IP.
    // The attempt is counted *before* the slow bcrypt check, so parallel requests
    // can't all slip past the limit; a correct password gives it back.
    const accountKey = user ? `user:${user.id}` : `name:${login.toLowerCase()}`;
    const ipKey = `ip:${ip}`;
    this.checkAttempts(accountKey, AuthService.MAX_FAILURES);
    this.checkAttempts(ipKey, AuthService.MAX_IP_FAILURES);
    this.recordFailure(accountKey);
    this.recordFailure(ipKey);

    if (!user?.passwordHash || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Kullanıcı adı veya şifre hatalı.');
    }
    this.failures.delete(accountKey);
    this.forgiveOne(ipKey);
    if (user.bannedAt) throw new ForbiddenException('Hesabın askıya alındı.');
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastIpHash: ipHash(ip) ?? undefined } });
    void markActive(this.prisma, user.id);
    return this.session(updated);
  }

  /** Google / Facebook: an existing link, else the same confirmed e-mail, else a new account. */
  async socialLogin(p: SocialProfile, invite?: string, ip?: string) {
    const idField = p.provider === 'google' ? 'googleId' : 'facebookId';
    let user = await this.prisma.user.findFirst({ where: { [idField]: p.id } });
    if (!user && p.email && p.emailVerified) {
      const byEmail = await this.prisma.user.findUnique({ where: { email: p.email } });
      if (byEmail) {
        user = await this.prisma.user.update({
          where: { id: byEmail.id },
          data: { [idField]: p.id, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date() },
        });
      }
    }
    if (!user) {
      if (!LIVE.flags.registration) throw new ForbiddenException('Yeni kayıtlar şu an kapalı.');
      const email = p.email && p.emailVerified && !(await this.prisma.user.findUnique({ where: { email: p.email } })) ? p.email : null;
      user = await this.createUser({
        username: await this.freeUsername(p.name),
        email,
        passwordHash: null,
        invite,
        [idField]: p.id,
        verified: !!email,
        ip,
      });
    }
    if (user.bannedAt) throw new ForbiddenException('Hesabın askıya alındı.');
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastIpHash: ipHash(ip) ?? undefined } });
    void markActive(this.prisma, user.id);
    return this.session(updated);
  }

  private async freeUsername(name: string): Promise<string> {
    const base = usernameBase(name);
    const reserved = reservedNames();
    for (let i = 0; i < 12; i++) {
      const candidate = i === 0 ? base : `${base.slice(0, 15)}${randomInt(100, 99999)}`;
      if (reserved.includes(candidate.toLowerCase())) continue;
      if (!(await this.prisma.user.findUnique({ where: { username: candidate }, select: { id: true } }))) return candidate;
    }
    return `oyuncu${randomInt(100000, 9999999)}`;
  }

  // ------------------------------------------------------------ forgot password (e-mail code)

  /** Always answers the same way, so it can't be used to find out which accounts exist. */
  async forgot(dto: ForgotDto, lang = 'tr') {
    const login = dto.login.trim();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: login }, { email: login.toLowerCase() }] },
      select: { id: true, email: true, bannedAt: true },
    });
    if (user?.email && !user.bannedAt) {
      try {
        await this.sendCode(user.id, user.email, 'reset', lang);
      } catch (e) {
        // Too soon / too many: say so (it reveals nothing the generic answer doesn't).
        if (e instanceof HttpException && e.getStatus() === HttpStatus.TOO_MANY_REQUESTS) throw e;
        this.log.warn(`Şifre kodu gönderilemedi #${user.id}`);
      }
    }
    return { ok: true };
  }

  async reset(dto: ResetDto, ip = 'unknown') {
    const login = dto.login.trim();
    const ipKey = `reset-ip:${ip}`;
    this.checkAttempts(ipKey, AuthService.MAX_IP_FAILURES);
    this.recordFailure(ipKey);
    const user = await this.prisma.user.findFirst({ where: { OR: [{ username: login }, { email: login.toLowerCase() }] } });
    if (!user) throw new BadRequestException('Kod hatalı.');
    await this.checkCode(user.id, 'reset', dto.code);
    this.forgiveOne(ipKey);
    if (user.bannedAt) throw new ForbiddenException('Hesabın askıya alındı.');
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      // The code came to this address, so it is confirmed too.
      data: { passwordHash: await bcrypt.hash(dto.password, 10), emailVerifiedAt: user.emailVerifiedAt ?? new Date(), lastLoginAt: new Date() },
    });
    this.failures.delete(`user:${user.id}`);
    return this.session(updated);
  }

  // ------------------------------------------------------------ account (signed in)

  async changePassword(userId: number, dto: PasswordDto) {
    if (dto.current === dto.password) throw new BadRequestException('Yeni şifre eskisiyle aynı olamaz.');
    await this.checkPassword(userId, dto.current);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(dto.password, 10) } });
    return { ok: true };
  }

  /** Add or change the e-mail (unconfirmed until the new code is typed). */
  async setEmail(userId: number, dto: EmailDto, lang = 'tr') {
    const email = dto.email.toLowerCase().trim();
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
    if (me.passwordHash) {
      if (!dto.password) throw new BadRequestException('Mevcut şifreni yaz.');
      await this.checkPassword(userId, dto.password);
    }
    if (me.email === email) throw new BadRequestException('Bu zaten senin e-postan.');
    const taken = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (taken) throw new ConflictException('Bu e-posta zaten kayıtlı.');
    try {
      await this.prisma.user.update({ where: { id: userId }, data: { email, emailVerifiedAt: null } });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Bu e-posta zaten kayıtlı.');
      throw e;
    }
    await this.prisma.emailCode.deleteMany({ where: { userId, purpose: 'verify' } });
    await this.sendCode(userId, email, 'verify', lang);
    return this.users.publicProfile(userId);
  }

  async resendVerify(userId: number, lang = 'tr') {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    if (!me.email) throw new BadRequestException('Önce bir e-posta ekle.');
    if (me.emailVerifiedAt) throw new BadRequestException('E-postan zaten onaylı.');
    await this.sendCode(userId, me.email, 'verify', lang);
    return { ok: true };
  }

  async verifyEmail(userId: number, code: string) {
    const row = await this.checkCode(userId, 'verify', code);
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    // The address changed after the code was sent: that code no longer counts.
    if (row.email !== me.email) throw new BadRequestException('Kodun süresi doldu, yeni kod iste.');
    await this.prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
    return this.users.publicProfile(userId);
  }

  async finishOnboarding(userId: number) {
    await this.prisma.user.update({ where: { id: userId }, data: { onboarded: true } });
    return this.users.publicProfile(userId);
  }

  /** Current password check for account changes, with the same attempt limit as login. */
  private async checkPassword(userId: number, password: string) {
    const key = `user:${userId}`;
    this.checkAttempts(key, AuthService.MAX_FAILURES);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
    if (!user.passwordHash) throw new BadRequestException('Bu hesapta şifre yok.');
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      this.recordFailure(key);
      throw new BadRequestException('Mevcut şifre hatalı.');
    }
  }

  me(userId: number) {
    return this.users.publicProfile(userId);
  }

  // ------------------------------------------------------------ e-mail codes

  private async sendCode(userId: number, email: string, purpose: CodePurpose, lang: string) {
    const last = await this.prisma.emailCode.findFirst({ where: { userId, purpose }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
    if (last && Date.now() - last.createdAt.getTime() < CODE_GAP_MS) {
      throw new HttpException('Yeni kod için bir dakika bekle.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const today = await this.prisma.emailCode.count({ where: { userId, purpose, createdAt: { gt: new Date(Date.now() - 24 * 3600_000) } } });
    if (today >= CODE_MAX_PER_DAY) throw new HttpException('Bugün çok fazla kod istedin. Yarın tekrar dene.', HttpStatus.TOO_MANY_REQUESTS);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Older codes of the same kind stop working; their rows stay for the daily count.
    await this.prisma.emailCode.updateMany({ where: { userId, purpose, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
    await this.prisma.emailCode.create({ data: { userId, purpose, email, codeHash: hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
    await this.mailer.sendCode(email, code, purpose, lang);
    this.log.log(`${purpose} kodu gönderildi #${userId} ${maskEmail(email)}`);
  }

  private async checkCode(userId: number, purpose: CodePurpose, code: string) {
    const row = await this.prisma.emailCode.findFirst({ where: { userId, purpose }, orderBy: { createdAt: 'desc' } });
    if (!row || row.expiresAt.getTime() < Date.now()) throw new BadRequestException('Kodun süresi doldu, yeni kod iste.');
    if (row.attempts >= CODE_MAX_TRIES) throw new BadRequestException('Çok fazla hatalı deneme, yeni kod iste.');
    // Count first (conditional), then compare: parallel guesses can't skip the limit.
    const counted = await this.prisma.emailCode.updateMany({ where: { id: row.id, attempts: { lt: CODE_MAX_TRIES } }, data: { attempts: { increment: 1 } } });
    if (!counted.count) throw new BadRequestException('Çok fazla hatalı deneme, yeni kod iste.');
    if (hashCode(code.replace(/\s/g, '')) !== row.codeHash) throw new BadRequestException('Kod hatalı.');
    await this.prisma.emailCode.update({ where: { id: row.id }, data: { expiresAt: new Date() } });
    return row;
  }

  // ------------------------------------------------------------ brute-force protection
  // In-memory is enough for a single server; move to Redis when there are several.

  private failures = new Map<string, { count: number; resetAt: number }>();
  private static readonly MAX_FAILURES = 5;
  /** One IP trying many accounts. */
  private static readonly MAX_IP_FAILURES = 30;
  private static readonly WINDOW_MS = 10 * 60_000;
  /** Above this many entries, expired ones are swept so the map can't grow forever. */
  private static readonly SWEEP_AT = 10_000;

  private checkAttempts(key: string, max: number): void {
    const entry = this.failures.get(key);
    if (!entry) return;
    if (Date.now() > entry.resetAt) {
      this.failures.delete(key);
      return;
    }
    if (entry.count >= max) {
      const minutes = Math.ceil((entry.resetAt - Date.now()) / 60_000);
      throw new HttpException(`Çok fazla hatalı deneme. ${minutes} dakika sonra tekrar dene.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const entry = this.failures.get(key);
    if (entry && now <= entry.resetAt) {
      entry.count++;
      return;
    }
    if (this.failures.size >= AuthService.SWEEP_AT) {
      for (const [k, e] of this.failures) if (now > e.resetAt) this.failures.delete(k);
    }
    this.failures.set(key, { count: 1, resetAt: now + AuthService.WINDOW_MS });
  }

  private forgiveOne(key: string): void {
    const entry = this.failures.get(key);
    if (!entry) return;
    if (--entry.count <= 0) this.failures.delete(key);
  }

  private async session(user: User) {
    // A new sign-in ends the account's session on any other device.
    const token = await this.sessions.start(user.id, user.username);
    return { token, user: await this.users.toPublic(user) };
  }
}

/** ADMIN_USERNAMES (.env): the owner accounts; nobody else may take these names. */
export function reservedNames(): string[] {
  return (process.env.ADMIN_USERNAMES ?? '').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean);
}
