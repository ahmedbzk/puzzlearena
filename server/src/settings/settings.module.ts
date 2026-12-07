import { Body, Controller, Get, Injectable, Module, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { AuthGuard, AuthUser, CurrentUser } from '../auth/auth.guard';
import { PrismaService } from '../prisma/prisma.service';

/** Built-in languages, or one added in the admin panel: any code like 'pt' or 'pt-BR'. */
export const LANGUAGES = ['tr', 'en', 'de', 'es', 'it', 'ru'];
const LANG_CODE = /^[a-z]{2}(-[A-Z]{2})?$/;

export class UpdateSettingsDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) masterVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) sfxVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) uiVolume?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) musicVolume?: number;
  @IsOptional() @IsBoolean() muted?: boolean;
  @IsOptional() @Matches(LANG_CODE) language?: string;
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
