import { Type } from 'class-transformer';
import { GAME_IDS, GameId } from '../users/progression';
import { ArrayMaxSize, ArrayMinSize, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, Min, ValidateNested, MaxLength } from 'class-validator';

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

  /** Final order, best first. Exactly one entry is the player. */
  @ValidateNested({ each: true })
  @Type(() => StandingDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(8)
  standings: StandingDto[];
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
