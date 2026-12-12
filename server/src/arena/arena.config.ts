import { GameId } from '../users/progression';

/** Ways to play online. Every one of them is game-agnostic; a game opts in via GAME_ARENA. */
export type ArenaKind = 'quick' | 'ranked' | 'duel' | 'royale' | 'private' | 'daily' | 'rush' | 'teams';
export type Variant = 'classic' | 'rotate';
export type AttackKind = 'scramble' | 'freeze' | 'fog';

export const QUEUE_KINDS = ['quick', 'ranked', 'duel', 'royale'] as const;
export type QueueKind = (typeof QUEUE_KINDS)[number];
export const SOLO_KINDS = ['daily', 'rush'] as const;
export type SoloKind = (typeof SOLO_KINDS)[number];

/** Procedural pictures the client can draw (ids from src/app/core/art/procedural-art.ts). */
export const PICTURES = ['sunset', 'aurora', 'crystal', 'synthwave', 'cappadocia', 'reef', 'nightcity', 'autumn', 'desert', 'lavender', 'galaxy'] as const;
/**
 * Daily puzzles pick from this fixed list: adding a picture to PICTURES must not change
 * which picture a day that already started shows.
 */
export const DAILY_PICTURES = ['sunset', 'aurora', 'crystal', 'synthwave', 'cappadocia', 'reef', 'nightcity', 'autumn'] as const;

export interface QueueRules {
  /** Sizes a player may pick (null = fixed by the mode, e.g. royale rounds). */
  modes: number[] | null;
  maxPlayers: number;
  /** Start as soon as this many humans wait. */
  minHumans: number;
  /** After this wait, start with whoever is there (bots fill up to `fillTo`, if allowed). */
  waitMs: number;
  fillBots: boolean;
  fillTo: number;
  ranked: boolean;
  sabotage: boolean;
  /** Match sizes the player may choose in the lobby (null = always maxPlayers). */
  players: number[] | null;
}

export const QUEUES: Record<QueueKind, QueueRules> = {
  quick: { modes: [24, 48, 100, 300], maxPlayers: 4, minHumans: 1, waitMs: 10_000, fillBots: true, fillTo: 4, ranked: false, sabotage: false, players: [2, 3, 4] },
  // Ranked only against real players: never filled with bots.
  ranked: { modes: [24, 48, 100, 300], maxPlayers: 4, minHumans: 2, waitMs: 20_000, fillBots: false, fillTo: 0, ranked: true, sabotage: false, players: [2, 3, 4] },
  duel: { modes: [24, 48, 100], maxPlayers: 2, minHumans: 1, waitMs: 10_000, fillBots: true, fillTo: 2, ranked: false, sabotage: true, players: null },
  royale: { modes: [48, 80, 150], maxPlayers: 8, minHumans: 1, waitMs: 15_000, fillBots: true, fillTo: 8, ranked: false, sabotage: false, players: [4, 6, 8] },
};

/** Battle royale: one puzzle per round, the slowest are knocked out each round. */
export const ROYALE_ROUNDS = [16, 24, 35, 48, 63, 80];
/**
 * Round sizes for a royale whose last round has `final` pieces (the lobby picks
 * 48 / 80 / 150): six rounds growing evenly from 16.
 */
export function royaleRounds(final: number): number[] {
  if (!final || final === 80) return ROYALE_ROUNDS;
  const n = ROYALE_ROUNDS.length;
  return Array.from({ length: n }, (_, i) => Math.round(16 * Math.pow(final / 16, i / (n - 1))));
}

/** Bot difficulty a lobby host can pick: seconds-per-step multiplier (higher = slower). */
export const BOT_LEVELS = { easy: 1.55, normal: 1.1, hard: 0.85, expert: 0.66 } as const;
export type BotLevel = keyof typeof BOT_LEVELS;
/** How many players drop out in a round with `alive` players. */
export function royaleCut(alive: number): number {
  return alive <= 2 ? 1 : Math.max(1, Math.floor(alive / 3));
}
export const ROYALE_BREAK_MS = 6_000;

/** Speed mode: solve as many puzzles as possible before time runs out. */
export const RUSH_DURATION_MS = 180_000;
export const RUSH_SIZES = [9, 12, 16, 20, 24, 30, 35, 42, 48];

/** Daily puzzle size by weekday (Sunday = 0). */
export const DAILY_SIZES = [100, 48, 100, 150, 100, 48, 300];

export const PRIVATE_MAX_PLAYERS = 8;

/**
 * What a lobby (party room) is set up to play: 'private' races inside the room,
 * the queue kinds send the whole party into matchmaking together.
 */
export const PARTY_KINDS = ['private', 'quick', 'ranked', 'duel', 'royale', 'teams'] as const;
/** Takım maçı (2v2): two teams of two in a room; a team wins when both of its players finish first. */
export const TEAM_SIZE = 2;
export const ROOM_NAME_MAX = 24;
/** Hızlı Oyun can search this many games at once. */
export const MAX_SEARCHES = 3;

/** Rooms that are always open on the Oyun Odaları list (hosted by league accounts). */
export const SHOWCASE_ROOMS: { game: string; party: 'private' | 'teams'; mode: number; maxPlayers: number; name: string }[] = [
  { game: 'jigsaw', party: 'private', mode: 48, maxPlayers: 4, name: 'Akşam Yapbozu' },
  { game: 'sudoku', party: 'teams', mode: 35, maxPlayers: 4, name: 'Sudoku Takımları' },
  { game: 'memory', party: 'private', mode: 24, maxPlayers: 6, name: 'Hafıza Kulübü' },
];
export type PartyKind = (typeof PARTY_KINDS)[number];
export const PRIVATE_MODES = [24, 48, 100, 150, 300, 500];

/**
 * Lobby → first move: loading and the curtain, the opening show (easy rounds keep the picture /
 * the cards up for 2 s, the jigsaw pieces then fly ~1.6 s) and a full 5-4-3-2-1.
 */
export const COUNTDOWN_MS = 10_500;
/** After the first finisher, the others get this long (scaled by the winner's time) before the round closes. */
export function graceAfterWinner(winnerMs: number): number {
  return Math.min(10 * 60_000, Math.max(45_000, Math.round(winnerMs * 0.6)));
}
/** Safety cap on one round (a stuck room still ends); a round also ends when all but one finished. */
export const MATCH_MAX_MS = 60 * 60_000;
/** A disconnected player is dropped from a running match after this long. */
export const RECONNECT_GRACE_MS = 30_000;

/** Sabotage (duel and optional in private rooms). */
export const ATTACK_COST = 6;
export const MAX_ENERGY = 12;
export const ATTACKS: Record<AttackKind, { durationMs: number; pieces?: number }> = {
  scramble: { durationMs: 0, pieces: 4 },
  freeze: { durationMs: 3_000 },
  fog: { durationMs: 5_000 },
};

/**
 * Anti-cheat speed limit: on average a merge can't come faster than this. Even very fast
 * players stay well above it over a whole puzzle (100 pieces ≥ ~35 s); merges that would
 * beat it are ignored. Short bursts (one drop joining several groups) are covered by
 * speedSlackMs(). Server bots don't go through this check (they run on BotSim).
 */
export const MIN_MS_PER_STEP = 350;
/** Head start on the speed limit: a few seconds, more for big puzzles (more multi-merge drops). */
export function speedSlackMs(totalSteps: number): number {
  return Math.max(3_000, totalSteps * 30);
}

/** Which games may use the arena today. Other games plug in their own rules later. */
export const GAME_ARENA: Partial<Record<GameId, true>> = { jigsaw: true, sudoku: true, memory: true };
