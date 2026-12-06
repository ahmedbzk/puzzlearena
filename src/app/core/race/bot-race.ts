import { Rng, subSeed } from '../../games/jigsaw/core/rng';

/**
 * Simulated rivals for the offline prototype.
 *
 * The real multiplayer server will push the same `Racer` shape for human
 * opponents, so the race HUD does not need to change when it arrives.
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

export class BotRace {
  private bots: BotState[] = [];
  private rng: Rng;

  /**
   * @param totalSteps number of connections needed to finish (pieces - 1)
   * @param botCount rivals to simulate (3 → 4-player match)
   * @param speed time multiplier per step (< 1 = faster bots)
   * @param speeds per-bot multipliers (lobby difficulty of each bot), on top of `speed`
   */
  constructor(seed: number, private totalSteps: number, botCount = 3, speed = 1, speeds?: number[]) {
    this.rng = new Rng(subSeed(seed, 7));
    const profiles = [...BOT_PROFILES].sort(() => this.rng.next() - 0.5).slice(0, botCount);
    // Small puzzles are faster per piece; very big ones get slower per piece.
    const base = 3.2 + Math.log10(Math.max(10, totalSteps)) * 0.9;
    const skills = [0.78, 1, 1.3, 1.55];
    profiles.forEach((p, i) => {
      const secondsPerStep = base * skills[i % skills.length] * this.rng.range(0.9, 1.15) * speed * (speeds?.[i] ?? 1);
      this.bots.push({
        racer: { id: `bot-${i}`, ...p, isPlayer: false, progress: 0, finishedAt: null },
        secondsPerStep,
        nextStepAt: this.delay(secondsPerStep) + 1500,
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
        bot.nextStepAt += this.delay(bot.secondsPerStep);
      }
    }
  }

  /** Exponential-ish random delay around the mean, in ms. */
  private delay(meanSeconds: number): number {
    const u = Math.max(0.05, this.rng.next());
    return Math.min(meanSeconds * 4, -Math.log(u) * meanSeconds * 0.7 + meanSeconds * 0.3) * 1000;
  }
}
