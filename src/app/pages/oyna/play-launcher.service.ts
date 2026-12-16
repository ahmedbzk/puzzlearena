import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import type { Variant } from '../../core/api/api.service';
import { SelectedGameService } from '../../core/games';
import { BotLevel, OnlineGame, PLAYER_OPTIONS, costsEnergy, pieceOptions } from '../../core/play-modes';
import { EnergyService } from '../../core/services/energy.service';
import { ART_THEMES } from '../../core/art/procedural-art';

/** Modes that are not a quick match and not a room: each is played in one picked game. */
export type OtherMode = 'duel' | 'royale' | 'rush' | 'bots';
export const OTHER_MODES: readonly OtherMode[] = ['duel', 'royale', 'rush', 'bots'];

export const DEFAULT_SIZE: Record<OnlineGame, number> = { jigsaw: 48, sudoku: 35, memory: 16 };

/** What a mode screen's left panel sets before BAŞLAT. */
export interface ModeSettings {
  /** Pieces / sudoku blanks / memory cards (royale: the last round's size). */
  size: number;
  variant: Variant;
  /** Royale: how many players. */
  players: number;
  /** Bots: how many rivals and how hard. */
  rivals: number;
  level: BotLevel;
  /** Bots in the puzzle: a picture id, 'random' or 'custom'. */
  picture: string;
  /** Bots: the match seed, so the bots shown are the ones you race. */
  seed: number;
}

/** Sizes a mode allows in a game ([] = fixed by the mode, e.g. rush). */
export function modeSizes(mode: OtherMode, game: OnlineGame) {
  return pieceOptions(mode, game);
}

/** The size to start with: the game's usual one if the mode allows it. */
export function defaultSize(mode: OtherMode, game: OnlineGame): number {
  const list = modeSizes(mode, game);
  if (!list.length) return 0;
  return list.some((s) => s.pieces === DEFAULT_SIZE[game]) ? DEFAULT_SIZE[game] : list[0].pieces;
}

export function defaultPlayers(mode: OtherMode): number {
  const list = PLAYER_OPTIONS[mode];
  return list.length ? list[list.length - 1] : 1;
}

/**
 * Starts Düello / Eleme / Hız Modu / Botlar straight from the mode screen: no second lobby.
 * Düello and Eleme go to matchmaking; "Arkadaşınla oyna" opens a room instead.
 */
@Injectable({ providedIn: 'root' })
export class PlayLauncherService {
  private router = inject(Router);
  private energy = inject(EnergyService);
  private selected = inject(SelectedGameService);

  /** Last settings per mode and game, so coming back keeps your choices. */
  private readonly memo = new Map<string, Partial<ModeSettings>>();
  remembered(mode: OtherMode, game: OnlineGame): Partial<ModeSettings> {
    return this.memo.get(`${mode}.${game}`) ?? {};
  }

  async start(mode: OtherMode, game: OnlineGame, s: ModeSettings, opts: { invite?: boolean } = {}): Promise<void> {
    this.selected.select(game);
    this.memo.set(`${mode}.${game}`, { ...s });
    if (mode === 'bots') return this.bots(game, s);
    if (mode === 'rush') {
      const q: Record<string, string> = { kind: 'rush', game };
      if (game === 'jigsaw') q['variant'] = s.variant;
      return void this.router.navigate(['/arena'], { queryParams: q });
    }
    if (costsEnergy(mode) && !(await this.energy.gate())) return;
    const q: Record<string, string | number> = { game, variant: game === 'jigsaw' ? s.variant : 'classic' };
    if (s.size) q['mode'] = s.size;
    if (mode === 'royale') q['players'] = s.players;
    if (opts.invite) {
      // With friends: a room of this mode with you as its host; they join, say ready, you start.
      Object.assign(q, { kind: 'private', party: mode, davet: 1 });
    } else {
      q['kind'] = mode;
    }
    void this.router.navigate(['/arena'], { queryParams: q });
  }

  private bots(game: OnlineGame, s: ModeSettings): void {
    const common = { seed: s.seed, rakip: s.rivals, zorluk: Array(s.rivals).fill(s.level).join(',') };
    if (game === 'sudoku') return void this.router.navigate(['/sudoku'], { queryParams: { zor: s.size, ...common } });
    if (game === 'memory') return void this.router.navigate(['/hafiza'], { queryParams: { kart: s.size, ...common } });
    // The puzzle has no 'random' picture of its own: pick one here.
    const picture = s.picture === 'random' ? ART_THEMES[Math.floor(Math.random() * ART_THEMES.length)].id : s.picture;
    void this.router.navigate(['/play'], { queryParams: { pieces: s.size, picture, variant: s.variant, ...common } });
  }
}
