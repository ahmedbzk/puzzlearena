import { LIVE } from '../live/live-config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { isUniqueViolation } from '../prisma/prisma-errors';
import { PrismaService } from '../prisma/prisma.service';
import { FREE_AVATAR_VALUES, STARTER_FRAME_ID } from '../shop/catalog';
import { applyCoins } from '../users/coin-ledger';
import { UsersService } from '../users/users.service';
import { LoginDto, PasswordDto, RecoverDto, RegisterDto } from './auth.dto';
import { makeRecoveryCode, normalizeCode } from './recovery-code';
import { markActive } from '../users/activity';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private users: UsersService,
  ) {}

  async register(dto: RegisterDto) {
    if (!LIVE.flags.registration) throw new ForbiddenException('Yeni kayıtlar şu an kapalı.');
    // Names in ADMIN_USERNAMES are reserved: whoever registered one would be made admin at the next restart.
    const reserved = (process.env.ADMIN_USERNAMES ?? '').split(',').map((n) => n.trim().toLowerCase()).filter(Boolean);
    if (reserved.includes(dto.username.trim().toLowerCase())) throw new BadRequestException('Bu kullanıcı adı alınamaz.');
    const email = dto.email?.toLowerCase().trim() || null;
    // Market avatars must be bought; only the free set can be picked at sign-up.
    if (dto.avatar && !FREE_AVATAR_VALUES.includes(dto.avatar)) {
      throw new BadRequestException('Bu avatar marketten satın alınmalı.');
    }
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ username: dto.username }, ...(email ? [{ email }] : [])] },
    });
    if (existing) {
      // Name matching is accent/case-insensitive in the DB, so decide by the e-mail instead.
      throw new ConflictException(
        email && existing.email === email ? 'Bu e-posta zaten kayıtlı.' : 'Bu kullanıcı adı alınmış.',
      );
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const recoveryCode = makeRecoveryCode();
    const user = await this.createUser(dto, email, passwordHash, await bcrypt.hash(normalizeCode(recoveryCode), 10));
    void markActive(this.prisma, user.id);
    // Shown once on the client: the only way back in without an e-mail.
    return { ...(await this.session(user)), recoveryCode };
  }

  private async createUser(dto: RegisterDto, email: string | null, passwordHash: string, recoveryHash: string) {
    try {
      return await this.insertUser(dto, email, passwordHash, recoveryHash);
    } catch (e) {
      // Two sign-ups with the same name at once: the unique index catches the second.
      if (isUniqueViolation(e)) throw new ConflictException('Bu kullanıcı adı veya e-posta alınmış.');
      throw e;
    }
  }

  private async insertUser(dto: RegisterDto, email: string | null, passwordHash: string, recoveryHash: string) {
    const code = dto.invite?.trim().toUpperCase();
    const inviter = code ? await this.prisma.user.findUnique({ where: { inviteCode: code }, select: { id: true, bannedAt: true } }) : null;
    const referredById = inviter && !inviter.bannedAt ? inviter.id : null;
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: dto.username,
          email,
          passwordHash,
          recoveryHash,
          referredById,
          avatar: dto.avatar ?? FREE_AVATAR_VALUES[0],
          frameItemId: STARTER_FRAME_ID,
          coins: 0,
          lastLoginAt: new Date(),
        },
      });
      await applyCoins(tx, created.id, LIVE.economy.signupCoins, 'signup', null, 'Hoş geldin hediyesi');
      if (referredById && LIVE.economy.referral.inviteeCoins > 0) {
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
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    void markActive(this.prisma, user.id);
    return this.session(updated);
  }

  async recover(dto: RecoverDto, ip = 'unknown') {
    const login = dto.login.trim();
    const user = await this.prisma.user.findFirst({ where: { OR: [{ username: login }, { email: login.toLowerCase() }] } });
    const accountKey = `recover:${user ? user.id : login.toLowerCase()}`;
    const ipKey = `recover-ip:${ip}`;
    this.checkAttempts(accountKey, AuthService.MAX_FAILURES);
    this.checkAttempts(ipKey, AuthService.MAX_IP_FAILURES);
    this.recordFailure(accountKey);
    this.recordFailure(ipKey);
    if (!user?.recoveryHash || !(await bcrypt.compare(normalizeCode(dto.code), user.recoveryHash))) {
      throw new UnauthorizedException('Kullanıcı adı veya kurtarma kodu hatalı.');
    }
    this.failures.delete(accountKey);
    this.forgiveOne(ipKey);
    if (user.bannedAt) throw new ForbiddenException('Hesabın askıya alındı.');
    // The code is used up: a new one replaces it.
    const recoveryCode = makeRecoveryCode();
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(dto.password, 10),
        recoveryHash: await bcrypt.hash(normalizeCode(recoveryCode), 10),
        lastLoginAt: new Date(),
      },
    });
    return { ...(await this.session(updated)), recoveryCode };
  }

  async changePassword(userId: number, dto: PasswordDto) {
    await this.checkPassword(userId, dto.current);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(dto.password, 10) } });
    return { ok: true };
  }

  async newRecoveryCode(userId: number, password: string) {
    await this.checkPassword(userId, password);
    const recoveryCode = makeRecoveryCode();
    await this.prisma.user.update({ where: { id: userId }, data: { recoveryHash: await bcrypt.hash(normalizeCode(recoveryCode), 10) } });
    return { recoveryCode };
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
    const token = await this.jwt.signAsync({ sub: user.id, username: user.username });
    return { token, user: await this.users.toPublic(user) };
  }
}
