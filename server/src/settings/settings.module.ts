import { Body, Controller, Get, Injectable, Module, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';

export const LANGUAGES = ['tr', 'en', 'de', 'es', 'it', 'ru'];

export class UpdateSettingsDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) masterVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) sfxVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) uiVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) musicVolume?: number;
  @IsOptional() @IsBoolean() muted?: boolean;
  @IsOptional() @IsIn(LANGUAGES) language?: string;
}

const DEFAULTS = { masterVolume: 80, sfxVolume: 80, uiVolume: 60, musicVolume: 45, muted: false, language: 'tr' };

/** Player preferences stored on the server so they follow the account. */
@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(userId: number) {
    const s = await this.prisma.userSettings.findUnique({ where: { userId } });
    return s ? pick(s) : DEFAULTS;
  }

  async update(userId: number, dto: UpdateSettingsDto) {
    const s = await this.prisma.userSettings.upsert({
      where: { userId },
      create: { userId, ...DEFAULTS, ...dto },
      update: dto,
    });
    return pick(s);
  }
}

function pick(s: typeof DEFAULTS) {
  return { masterVolume: s.masterVolume, sfxVolume: s.sfxVolume, uiVolume: s.uiVolume, musicVolume: s.musicVolume, muted: s.muted, language: s.language };
}

@Controller('settings')
@UseGuards(AuthGuard)
export class SettingsController {
  constructor(private settings: SettingsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.settings.get(user.id);
  }

  @Put()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(user.id, dto);
  }
}

@Module({ controllers: [SettingsController], providers: [SettingsService] })
export class SettingsModule {}
