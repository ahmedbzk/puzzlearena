import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { FREE_AVATAR_VALUES, STARTER_FRAME_ID } from '../shop/catalog';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto, LoginDto, RegisterDto } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private users: UsersService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto.email?.toLowerCase().trim() || null;
    // Market avatars must be bought; only the free set can be picked at sign-up.
    if (dto.avatar && !FREE_AVATAR_VALUES.includes(dto.avatar)) {
      throw new BadRequestException('Bu avatar marketten satın alınmalı.');
    }
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ username: dto.username }, ...(email ? [{ email }] : [])] },
    });
    if (existing) {
      throw new ConflictException(
        existing.username.toLowerCase() === dto.username.toLowerCase()
          ? 'Bu kullanıcı adı alınmış.'
          : 'Bu e-posta zaten kayıtlı.',
      );
    }
    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        email,
        passwordHash: await bcrypt.hash(dto.password, 10),
        avatar: dto.avatar ?? FREE_AVATAR_VALUES[0],
        frameItemId: STARTER_FRAME_ID,
        lastLoginAt: new Date(),
      },
    });
    return this.session(user);
  }

  async login(dto: LoginDto, ip = 'unknown') {
    const login = dto.login.trim();
    const key = `${ip}|${login.toLowerCase()}`;
    this.checkAttempts(key);
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: login }, { email: login.toLowerCase() }] },
    });
    if (!user?.passwordHash || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      this.recordFailure(key);
      throw new UnauthorizedException('Kullanıcı adı veya şifre hatalı.');
    }
    this.failures.delete(key);
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.session(updated);
  }

  me(userId: number) {
    return this.users.publicProfile(userId);
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash || !(await bcrypt.compare(dto.current, user.passwordHash))) {
      throw new UnauthorizedException('Mevcut şifre hatalı.');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(dto.next, 10) } });
    return { ok: true };
  }

  // ------------------------------------------------------------ brute-force protection
  // In-memory is enough for a single server; move to Redis when there are several.

  private failures = new Map<string, { count: number; resetAt: number }>();
  private static readonly MAX_FAILURES = 5;
  private static readonly WINDOW_MS = 10 * 60_000;

  private checkAttempts(key: string): void {
    const entry = this.failures.get(key);
    if (!entry) return;
    if (Date.now() > entry.resetAt) {
      this.failures.delete(key);
      return;
    }
    if (entry.count >= AuthService.MAX_FAILURES) {
      const minutes = Math.ceil((entry.resetAt - Date.now()) / 60_000);
      throw new HttpException(`Çok fazla hatalı deneme. ${minutes} dakika sonra tekrar dene.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private recordFailure(key: string): void {
    const entry = this.failures.get(key);
    if (entry && Date.now() <= entry.resetAt) entry.count++;
    else this.failures.set(key, { count: 1, resetAt: Date.now() + AuthService.WINDOW_MS });
  }

  private async session(user: User) {
    const token = await this.jwt.signAsync({ sub: user.id, username: user.username });
    return { token, user: await this.users.toPublic(user) };
  }
}
