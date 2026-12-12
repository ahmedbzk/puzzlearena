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

const QUICK_GAMES = ['jigsaw', 'sudoku', 'memory'];

/** What Hızlı Oyun remembers: the games ticked and each game's mode and size. */
export interface QuickPrefs {
  games: string[];
  cfg: Record<string, { ranked: boolean; size: number }>;
}

/** Keeps only known games and sane values; anything else is dropped, never stored. */
export function cleanQuickPrefs(raw: unknown): QuickPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { games?: unknown; cfg?: unknown };
  const games = Array.isArray(r.games) ? [...new Set(r.games.filter((g): g is string => QUICK_GAMES.includes(g as string)))] : [];
  const cfg: QuickPrefs['cfg'] = {};
  const rc = (r.cfg && typeof r.cfg === 'object' ? r.cfg : {}) as Record<string, { ranked?: unknown; size?: unknown }>;
  for (const g of QUICK_GAMES) {
    const c = rc[g];
    const size = Number(c?.size);
    if (c && Number.isInteger(size) && size >= 4 && size <= 400) cfg[g] = { ranked: c.ranked === true, size };
  }
  return { games, cfg };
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

  async quick(userId: number): Promise<QuickPrefs> {
    const s = await this.prisma.userSettings.findUnique({ where: { userId }, select: { quickPrefs: true } });
    if (!s?.quickPrefs) return { games: [], cfg: {} };
    try {
      return cleanQuickPrefs(JSON.parse(s.quickPrefs));
    } catch {
      return { games: [], cfg: {} };
    }
  }

  async saveQuick(userId: number, raw: unknown): Promise<QuickPrefs> {
    const prefs = cleanQuickPrefs(raw);
    const quickPrefs = JSON.stringify(prefs);
    await this.prisma.userSettings.upsert({ where: { userId }, create: { userId, ...DEFAULTS, quickPrefs }, update: { quickPrefs } });
    return prefs;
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

  @Get('quick')
  quick(@CurrentUser() user: AuthUser) {
    return this.settings.quick(user.id);
  }

  @Put('quick')
  saveQuick(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.settings.saveQuick(user.id, body);
  }

  @Put()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(user.id, dto);
  }
}

@Module({ controllers: [SettingsController], providers: [SettingsService] })
export class SettingsModule {}
