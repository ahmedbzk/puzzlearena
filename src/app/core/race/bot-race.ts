import { Rng, subSeed } from '../../games/jigsaw/core/rng';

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
  { name: 'KedyKraliçe', avatar: '🐱', color: '#f472b6' },
  { name: 'PuzzleUstası', avatar: '🦊', color: '#fb923c' },
  { name: 'Ayşe_42', avatar: '🦉', color: '#a78bfa' },
  { name: 'HızlıMert', avatar: '🐺', color: '#38bdf8' },
  { name: 'ZeynepPro', avatar: '🐼', color: '#4ade80' },
  { name: 'Parçacı', avatar: '🐯', color: '#facc15' },
];
const SKILLS = [0.78, 1, 1.3, 1.55];

export class BotRace {
  private bots: BotState[] = [];

  /**
   * @param totalSteps number of steps needed to finish (pieces - 1, cells, pairs)
   * @param botCount rivals to simulate (3 → 4-player match)
   * @param speed time multiplier per step (< 1 = faster bots)
   * @param speeds per-bot multipliers (lobby difficulty of each bot), on top of `speed`
   */
  constructor(seed: number, private totalSteps: number, botCount = 3, speed = 1, speeds?: number[]) {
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
      const secondsPerStep = base * SKILLS[i % SKILLS.length] * rng.range(0.9, 1.15) * speed * (speeds?.[i] ?? 1);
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

/** Exponential-ish random delay around the mean, in ms. */
function delay(rng: Rng, meanSeconds: number): number {
  const u = Math.max(0.05, rng.next());
  return Math.min(meanSeconds * 4, -Math.log(u) * meanSeconds * 0.7 + meanSeconds * 0.3) * 1000;
}
