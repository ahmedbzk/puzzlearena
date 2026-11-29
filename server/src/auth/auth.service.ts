import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { FREE_AVATAR_VALUES, STARTER_FRAME_ID } from '../shop/catalog';
import { UsersService } from '../users/users.service';
import { LoginDto, RegisterDto } from './auth.dto';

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

  async login(dto: LoginDto) {
    const login = dto.login.trim();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ username: login }, { email: login.toLowerCase() }] },
    });
    if (!user?.passwordHash || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Kullanıcı adı veya şifre hatalı.');
    }
    const updated = await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.session(updated);
  }

  me(userId: number) {
    return this.users.publicProfile(userId);
  }

  private async session(user: User) {
    const token = await this.jwt.signAsync({ sub: user.id, username: user.username });
    return { token, user: await this.users.toPublic(user) };
  }
}
