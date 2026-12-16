/**
 * Pure helpers that must give exactly the same results as the client
 * (src/app/games/jigsaw/core/rng.ts, jigsaw-layout.ts chooseGrid, core/race/bot-race.ts).
 * Keep them in sync when either side changes.
 */

/** mulberry32, same as the client. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

export function subSeed(seed: number, salt: number): number {
  return (Math.imul(seed ^ 0x5bd1e995, 0x27d4eb2d) + salt * 0x165667b1) >>> 0;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** Grid the client builds for a requested piece count (online pictures are always 4:3). */
export function chooseGrid(pieceCount: number, aspect: number): { cols: number; rows: number } {
  let best = { cols: 2, rows: 2, score: Infinity };
  for (let cols = 2; cols <= 80; cols++) {
    for (let rows = 2; rows <= 80; rows++) {
      const count = cols * rows;
      const pieceAspect = aspect / (cols / rows);
      const score = Math.abs(count - pieceCount) / pieceCount + Math.abs(Math.log(pieceAspect)) * 0.6;
      if (score < best.score) best = { cols, rows, score };
    }
  }
  return { cols: best.cols, rows: best.rows };
}

export const ONLINE_ASPECT = 4 / 3;

// ------------------------------------------------------------ bots

export interface BotProfile {
  name: string;
  avatar: string;
  color: string;
}

export const BOT_PROFILES: BotProfile[] = [
  { name: 'KedyKraliçe', avatar: 'art:starcat', color: '#f472b6' },
  { name: 'PuzzleUstası', avatar: 'art:dapperfox', color: '#fb923c' },
  { name: 'Ayşe_42', avatar: 'art:owlwizard', color: '#a78bfa' },
  { name: 'HızlıMert', avatar: 'art:yeti', color: '#38bdf8' },
  { name: 'ZeynepPro', avatar: 'svg:panda', color: '#4ade80' },
  { name: 'Parçacı', avatar: 'art:lionking', color: '#facc15' },
  { name: 'Deniz.K', avatar: 'art:axolotl', color: '#22d3ee' },
  { name: 'Kartal34', avatar: 'art:skyeagle', color: '#f87171' },
];

/** Colours for human players (bots bring their own). */
export const PLAYER_COLORS = ['#7c5cff', '#f472b6', '#38bdf8', '#4ade80', '#facc15', '#fb923c', '#a78bfa', '#22d3ee'];

/** A simulated rival: same pacing model as the client's offline bots. */
export class BotSim {
  steps = 0;
  finishedAt: number | null = null;
  private nextStepAt: number;
  private readonly secondsPerStep: number;

  constructor(
    private rng: Rng,
    private totalSteps: number,
    skill: number,
    speed = 1,
    /** Mean seconds per step for a normal bot (per game); default = jigsaw pace. */
    baseSeconds?: number,
  ) {
    const base = baseSeconds ?? 3.2 + Math.log10(Math.max(10, totalSteps)) * 0.9;
    this.secondsPerStep = base * skill * rng.range(0.9, 1.15) * speed;
    this.nextStepAt = this.delay() + 1500;
  }

  get progress(): number {
    return this.totalSteps ? this.steps / this.totalSteps : 1;
  }

  /** Advance to `elapsedMs` since the round started; returns steps taken now. */
  update(elapsedMs: number): number {
    let taken = 0;
    while (this.finishedAt === null && elapsedMs >= this.nextStepAt) {
      this.steps++;
      taken++;
      if (this.steps >= this.totalSteps) this.finishedAt = Math.round(this.nextStepAt);
      this.nextStepAt += this.delay();
    }
    return taken;
  }

  private delay(): number {
    const mean = this.secondsPerStep;
    const u = Math.max(0.05, this.rng.next());
    return Math.min(mean * 4, -Math.log(u) * mean * 0.7 + mean * 0.3) * 1000;
  }
}

export const BOT_SKILLS = [0.78, 1, 1.3, 1.55, 1.15, 0.9, 1.4, 1.05];

// ------------------------------------------------------------ progress validation

/**
 * Union-find over the pieces plus one "board" node. A link (a, b) is valid when
 * b is a grid neighbour of a, or b = -1 (merged into the board group).
 * Progress mirrors the client engine: steps = pieceCount - number of piece
 * clusters (pieces linked through the board count as one cluster); the puzzle
 * is done when every piece is in one cluster.
 */
export class JigsawTracker {
  private parent: Int32Array;
  /** Pieces in each root's set (the board node itself is not a piece). */
  private size: Int32Array;
  private clusters: number;
  readonly pieceCount: number;
  /** Steps needed to finish. */
  readonly total: number;

  constructor(
    readonly cols: number,
    readonly rows: number,
  ) {
    const n = cols * rows;
    this.pieceCount = n;
    this.total = n - 1;
    this.clusters = n;
    this.parent = new Int32Array(n + 1);
    this.size = new Int32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      this.parent[i] = i;
      this.size[i] = i < n ? 1 : 0;
    }
  }

  get steps(): number {
    return this.pieceCount - this.clusters;
  }

  get done(): boolean {
    return this.clusters <= 1;
  }

  /** 'merged' (two sets joined), 'same' (already connected: harmless repeat), 'invalid'. */
  link(a: number, b: number): 'merged' | 'same' | 'invalid' {
    const n = this.pieceCount;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a >= n || b < -1 || b >= n || a === b) return 'invalid';
    if (b !== -1 && !this.neighbours(a, b)) return 'invalid';
    const ra = this.find(a);
    const rb = this.find(b === -1 ? n : b);
    if (ra === rb) return 'same';
    // Joining two sets that both hold pieces removes one cluster; joining the empty board doesn't.
    if (this.size[ra] > 0 && this.size[rb] > 0) this.clusters--;
    this.parent[ra] = rb;
    this.size[rb] += this.size[ra];
    return 'merged';
  }

  private neighbours(a: number, b: number): boolean {
    const sameRow = Math.floor(a / this.cols) === Math.floor(b / this.cols);
    return (Math.abs(a - b) === 1 && sameRow) || Math.abs(a - b) === this.cols;
  }

  private find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
}
