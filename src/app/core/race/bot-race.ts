import { Rng, subSeed } from '../../games/jigsaw/core/rng';
import type { BotLevel } from '../play-modes';

/**
 * Simulated rivals of a bot match.
 *
 * The server replays the same race (server/src/matches/bot-race.ts: keep the two the same)
 * to decide the standings, so every bot draws from its own seeded sequence: its finish
 * time depends only on the seed, the board and its level, never on the screen's ticks.
 */

export interface Racer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isPlayer: boolean;
  /** 0 … 1 */
  progress: number;
  /** ms since race start, null while still playing. */
  finishedAt: number | null;
}

interface BotState {
  racer: Racer;
  rng: Rng;
  secondsPerStep: number;
  nextStepAt: number;
  steps: number;
}

const BOT_PROFILES = [
  { name: 'KedyKraliçe', avatar: 'art:starcat', color: '#f472b6' },
  { name: 'PuzzleUstası', avatar: 'art:dapperfox', color: '#fb923c' },
  { name: 'Ayşe_42', avatar: 'art:owlwizard', color: '#a78bfa' },
  { name: 'HızlıMert', avatar: 'art:yeti', color: '#38bdf8' },
  { name: 'ZeynepPro', avatar: 'svg:panda', color: '#4ade80' },
  { name: 'Parçacı', avatar: 'art:lionking', color: '#facc15' },
];
const SKILLS = [0.78, 1, 1.3, 1.55];

export class BotRace {
  private bots: BotState[] = [];

  /**
   * @param totalSteps number of steps needed to finish (pieces - 1, cells, pairs)
   * @param botCount rivals to simulate (3 → 4-player match)
   * @param speed time multiplier per step (< 1 = faster bots)
   * @param speeds per-bot multipliers (lobby difficulty of each bot), on top of `speed`
   * @param seatSpread bots also differ by seat (0.78 … 1.55x); off, a bot's level alone sets its pace
   */
  constructor(seed: number, private totalSteps: number, botCount = 3, speed = 1, speeds?: number[], seatSpread = true) {
    const pick = new Rng(subSeed(seed, 7));
    const profiles = [...BOT_PROFILES];
    for (let i = profiles.length - 1; i > 0; i--) {
      const j = Math.floor(pick.next() * (i + 1));
      [profiles[i], profiles[j]] = [profiles[j], profiles[i]];
    }
    // Small puzzles are faster per piece; very big ones get slower per piece.
    const base = 3.2 + Math.log10(Math.max(10, totalSteps)) * 0.9;
    profiles.slice(0, botCount).forEach((p, i) => {
      const rng = new Rng(subSeed(seed, 70 + i));
      const skill = seatSpread ? SKILLS[i % SKILLS.length] : 1;
      const secondsPerStep = base * skill * rng.range(0.9, 1.15) * speed * (speeds?.[i] ?? 1);
      this.bots.push({
        racer: { id: `bot-${i}`, ...p, isPlayer: false, progress: 0, finishedAt: null },
        rng,
        secondsPerStep,
        nextStepAt: delay(rng, secondsPerStep) + 1500,
        steps: 0,
      });
    });
  }

  get racers(): Racer[] {
    return this.bots.map((b) => b.racer);
  }

  /** Advance the simulation to `elapsedMs` since the race started. */
  update(elapsedMs: number): void {
    for (const bot of this.bots) {
      while (bot.racer.finishedAt === null && elapsedMs >= bot.nextStepAt) {
        bot.steps++;
        bot.racer.progress = bot.steps / this.totalSteps;
        if (bot.steps >= this.totalSteps) {
          bot.racer.finishedAt = bot.nextStepAt;
          bot.racer.progress = 1;
        }
        bot.nextStepAt += delay(bot.rng, bot.secondsPerStep);
      }
    }
  }
}

/**
 * How long offline bots take, per game. Calibrated so a bot of each level finishes, on
 * average: jigsaw 24 pieces easy 3:00 · normal 2:12 · hard 1:30 · expert 1:06, and sudoku
 * (35 empty cells) twice that. Other sizes follow the same per-step formula (BotRace).
 * Memory keeps its original pace. Keep this table the same on the client and the server.
 */
export const BOT_TUNING: Record<'jigsaw' | 'sudoku' | 'memory', { pace: Record<number, number> | number; levels: Record<BotLevel, number>; seatSpread: boolean }> = {
  jigsaw: { pace: 1.296, levels: { easy: 1.368, normal: 1, hard: 0.678, expert: 0.494 }, seatSpread: false },
  sudoku: { pace: { 35: 1.66, 45: 2.405, 52: 3.15 }, levels: { easy: 1.368, normal: 1, hard: 0.678, expert: 0.494 }, seatSpread: false },
  memory: { pace: 1, levels: { easy: 1.4, normal: 1, hard: 0.8, expert: 0.62 }, seatSpread: true },
};

/** The bot race of an offline match: steps = pieces - 1 (jigsaw), empty cells (sudoku), pairs (memory). */
export function botRaceFor(game: string, seed: number, steps: number, mode: number, levels: BotLevel[]): BotRace {
  const t = BOT_TUNING[game as keyof typeof BOT_TUNING] ?? BOT_TUNING.jigsaw;
  const pace = typeof t.pace === 'number' ? t.pace : (t.pace[mode] ?? 1);
  return new BotRace(seed, steps, levels.length, pace, levels.map((l) => t.levels[l] ?? 1), t.seatSpread);
}

/** Exponential-ish random delay around the mean, in ms. */
function delay(rng: Rng, meanSeconds: number): number {
  const u = Math.max(0.05, rng.next());
  return Math.min(meanSeconds * 4, -Math.log(u) * meanSeconds * 0.7 + meanSeconds * 0.3) * 1000;
}
