import { Type } from 'class-transformer';
import { GAME_IDS, GameId } from '../users/progression';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateNested, MaxLength } from 'class-validator';
import { OFFLINE_BOT_LEVELS, OfflineBotLevel } from './bot-race';

/** Longest race accepted (24 h); also keeps times inside the INT column. */
export const MAX_RACE_MS = 86_400_000;

export class StandingDto {
  @IsBoolean()
  isPlayer: boolean;

  @IsString()
  @Length(1, 32)
  name: string;

  @IsOptional()
  @IsString()
  @Length(0, 16)
  avatar?: string;

  /** ms since race start, null if the racer hadn't finished. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_RACE_MS)
  finishedAt: number | null;

  @IsNumber()
  @Min(0)
  @Max(1)
  progress: number;
}

export class PlayStatsDto {
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  moves: number;

  @IsBoolean()
  previewUsed: boolean;

  @IsBoolean()
  ghostUsed: boolean;

  @IsBoolean()
  edgesUsed: boolean;

  /** Sudoku: wrong digits, each of which added a time penalty to the reported time. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  mistakes?: number;
}

export class StartMatchDto {
  @IsIn(GAME_IDS)
  gameType: GameId;

  /** Size of the match (pieces / empty cells / cards): the result must use the same. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5000)
  mode?: number;

  /** Level of each rival bot (1-3 of them), as picked in the lobby. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @IsIn(OFFLINE_BOT_LEVELS, { each: true })
  bots?: OfflineBotLevel[];
}

/** A memory card turned up in a bot match: the server answers with its face. */
export class PreviewDto {
  @IsString()
  @MaxLength(36)
  ticketId: string;
}

export class FlipCardDto {
  @IsString()
  @MaxLength(36)
  ticketId: string;

  @IsInt()
  @Min(0)
  @Max(63)
  card: number;

  /** ms since the start of the race on the client's clock (paused time not counted). */
  @IsInt()
  @Min(0)
  @Max(MAX_RACE_MS)
  t: number;
}

export class SubmitMatchDto {
  @IsIn(GAME_IDS)
  gameType: GameId;

  /** From POST /matches/start; without it the match is practice. */
  @IsOptional()
  @IsString()
  @MaxLength(36)
  ticketId?: string;

  @IsBoolean()
  ranked: boolean;

  @IsInt()
  @Min(2)
  @Max(5000)
  mode: number;

  @IsInt()
  @Min(4)
  @Max(5000)
  pieceCount: number;

  @IsInt()
  @Min(0)
  seed: number;

  @IsString()
  @Length(1, 32)
  picture: string;

  /** When the countdown ended (client clock, ISO 8601). */
  @IsDateString()
  startedAt: string;

  @IsOptional()
  @IsIn(['classic', 'rotate'])
  variant?: 'classic' | 'rotate';

  @ValidateNested()
  @Type(() => PlayStatsDto)
  stats: PlayStatsDto;

  /** The player's time (ms since the start). */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_RACE_MS)
  timeMs?: number;

  /** Sudoku: the solved grid (proof of the solve). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(81)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(9, { each: true })
  grid?: number[];

  /** Jigsaw: when each join happened, in ms after the start (one per merge). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @IsInt({ each: true })
  @Min(0, { each: true })
  joins?: number[];

  /**
   * The order the client showed. Not trusted: the server replays the bots' race from the
   * ticket and builds the standings itself. Older clients send the player's time only here.
   */
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => StandingDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(8)
  standings?: StandingDto[];
}

/** Encoded replay string from the client (format owned by the client's replay codec). */
export class SaveReplayDto {
  @IsInt()
  @Min(0)
  @Max(MAX_RACE_MS)
  durationMs: number;

  @IsString()
  @Length(2, 1_500_000)
  data: string;
}
