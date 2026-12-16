import { Rng, subSeed } from '../arena/shared';

/**
 * Bots of an offline match (the server's copy of the client's src/app/core/race/bot-race.ts:
 * keep the two the same). Every bot draws from its own seeded sequence, so its finish time
 * depends only on the seed, the board and its level, never on how often the screen updated.
 * The server replays it to decide the standings instead of trusting the client's list.
 */

export interface BotRacer {
  id: string;
  name: string;
  avatar: string;
  progress: number;
  finishedAt: number | null;
}

/** Lobby difficulties, slowest first. */
export const OFFLINE_BOT_LEVELS = ['easy', 'normal', 'hard', 'expert'] as const;
export type OfflineBotLevel = (typeof OFFLINE_BOT_LEVELS)[number];

/**
 * How long offline bots take, per game. Calibrated so a bot of each level finishes, on
 * average: jigsaw 24 pieces easy 3:00 · normal 2:12 · hard 1:30 · expert 1:06, and sudoku
 * (35 empty cells) twice that. Other sizes follow the same per-step formula (BotRace).
 * Memory keeps its original pace. Keep this table the same on the client and the server.
 */
export const BOT_TUNING: Record<'jigsaw' | 'sudoku' | 'memory', { pace: Record<number, number> | number; levels: Record<OfflineBotLevel, number>; seatSpread: boolean }> = {
  jigsaw: { pace: 1.296, levels: { easy: 1.368, normal: 1, hard: 0.678, expert: 0.494 }, seatSpread: false },
  sudoku: { pace: { 35: 1.66, 45: 2.405, 52: 3.15 }, levels: { easy: 1.368, normal: 1, hard: 0.678, expert: 0.494 }, seatSpread: false },
  memory: { pace: 1, levels: { easy: 1.4, normal: 1, hard: 0.8, expert: 0.62 }, seatSpread: true },
};

/**
 * Reward weight of a bot match: beating one easy bot is worth less than beating three
 * experts. 1 for the default (three normal bots).
 */
const LEVEL_WEIGHT: Record<OfflineBotLevel, number> = { easy: 0.6, normal: 1, hard: 1.15, expert: 1.3 };
const RIVALS_WEIGHT = [0, 0.75, 0.9, 1];
export function botRewardScale(levels: OfflineBotLevel[]): number {
  if (!levels.length) return 0.5;
  const avg = levels.reduce((s, l) => s + LEVEL_WEIGHT[l], 0) / levels.length;
  return avg * (RIVALS_WEIGHT[Math.min(3, levels.length)] ?? 1);
}

const BOT_PROFILES = [
  { name: 'KedyKraliçe', avatar: 'art:starcat' },
  { name: 'PuzzleUstası', avatar: 'art:dapperfox' },
  { name: 'Ayşe_42', avatar: 'art:owlwizard' },
  { name: 'HızlıMert', avatar: 'art:yeti' },
  { name: 'ZeynepPro', avatar: 'svg:panda' },
  { name: 'Parçacı', avatar: 'art:lionking' },
];
const SKILLS = [0.78, 1, 1.3, 1.55];

interface BotState {
  racer: BotRacer;
  rng: Rng;
  secondsPerStep: number;
  nextStepAt: number;
  steps: number;
}

export class BotRace {
  private bots: BotState[] = [];

  /** seatSpread: bots also differ by seat (0.78 … 1.55x); off, a bot's level alone sets its pace. */
  constructor(seed: number, private totalSteps: number, botCount = 3, speed = 1, speeds?: number[], seatSpread = true) {
    const pick = new Rng(subSeed(seed, 7));
    const profiles = [...BOT_PROFILES];
    for (let i = profiles.length - 1; i > 0; i--) {
      const j = Math.floor(pick.next() * (i + 1));
      [profiles[i], profiles[j]] = [profiles[j], profiles[i]];
    }
    const base = 3.2 + Math.log10(Math.max(10, totalSteps)) * 0.9;
    profiles.slice(0, botCount).forEach((p, i) => {
      const rng = new Rng(subSeed(seed, 70 + i));
      const skill = seatSpread ? SKILLS[i % SKILLS.length] : 1;
      const secondsPerStep = base * skill * rng.range(0.9, 1.15) * speed * (speeds?.[i] ?? 1);
      this.bots.push({
        racer: { id: `bot-${i}`, ...p, progress: 0, finishedAt: null },
        rng,
        secondsPerStep,
        nextStepAt: delay(rng, secondsPerStep) + 1500,
        steps: 0,
      });
    });
  }

  get racers(): BotRacer[] {
    return this.bots.map((b) => b.racer);
  }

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

/** The bot race of an offline match: steps = pieces - 1 (jigsaw), empty cells (sudoku), pairs (memory). */
export function offlineBotRace(game: string, seed: number, steps: number, mode: number, levels: OfflineBotLevel[]): BotRace {
  const t = BOT_TUNING[game as keyof typeof BOT_TUNING] ?? BOT_TUNING.jigsaw;
  const pace = typeof t.pace === 'number' ? t.pace : (t.pace[mode] ?? 1);
  return new BotRace(seed, steps, levels.length, pace, levels.map((l) => t.levels[l] ?? 1), t.seatSpread);
}

/** Exponential-ish random delay around the mean, in ms. */
function delay(rng: Rng, meanSeconds: number): number {
  const u = Math.max(0.05, rng.next());
  return Math.min(meanSeconds * 4, -Math.log(u) * meanSeconds * 0.7 + meanSeconds * 0.3) * 1000;
}
