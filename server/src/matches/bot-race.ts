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

/** Lobby difficulty: time multiplier per step (higher = slower bot). */
export const OFFLINE_BOT_SPEED = { easy: 1.4, normal: 1, hard: 0.8, expert: 0.62 } as const;
export type OfflineBotLevel = keyof typeof OFFLINE_BOT_SPEED;
export const OFFLINE_BOT_LEVELS = Object.keys(OFFLINE_BOT_SPEED) as OfflineBotLevel[];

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
  { name: 'KedyKraliçe', avatar: '🐱' },
  { name: 'PuzzleUstası', avatar: '🦊' },
  { name: 'Ayşe_42', avatar: '🦉' },
  { name: 'HızlıMert', avatar: '🐺' },
  { name: 'ZeynepPro', avatar: '🐼' },
  { name: 'Parçacı', avatar: '🐯' },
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

  constructor(seed: number, private totalSteps: number, botCount = 3, speed = 1, speeds?: number[]) {
    const pick = new Rng(subSeed(seed, 7));
    const profiles = [...BOT_PROFILES];
    for (let i = profiles.length - 1; i > 0; i--) {
      const j = Math.floor(pick.next() * (i + 1));
      [profiles[i], profiles[j]] = [profiles[j], profiles[i]];
    }
    const base = 3.2 + Math.log10(Math.max(10, totalSteps)) * 0.9;
    profiles.slice(0, botCount).forEach((p, i) => {
      const rng = new Rng(subSeed(seed, 70 + i));
      const secondsPerStep = base * SKILLS[i % SKILLS.length] * rng.range(0.9, 1.15) * speed * (speeds?.[i] ?? 1);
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

/** Exponential-ish random delay around the mean, in ms. */
function delay(rng: Rng, meanSeconds: number): number {
  const u = Math.max(0.05, rng.next());
  return Math.min(meanSeconds * 4, -Math.log(u) * meanSeconds * 0.7 + meanSeconds * 0.3) * 1000;
}
