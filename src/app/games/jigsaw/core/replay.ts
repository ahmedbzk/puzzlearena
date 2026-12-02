/**
 * Jigsaw actions and replays.
 *
 * Every state change of a board is one of these actions. Replaying the same
 * action list on a fresh engine built from the same layout reproduces the
 * same clusters and positions exactly.
 */

export type JigsawAction =
  /** Group containing piece i dropped, piece i's core top-left at (x, y). */
  | { k: 'd'; i: number; x: number; y: number }
  /** Loose single piece i rotated to r (quarter turns). */
  | { k: 'r'; i: number; r: 0 | 1 | 2 | 3 }
  /** Gather edges. */
  | { k: 'e' }
  /** Scramble attack received. */
  | { k: 's'; seed: number; n: number };

export interface JigsawReplay {
  v: 1;
  seed: number;
  /** Requested piece count (as passed to createJigsawLayout). */
  pieces: number;
  picture: string;
  variant: 'classic' | 'rotate';
  durationMs: number;
  /** [ms since start, action] */
  actions: [number, JigsawAction][];
}

export const MAX_REPLAY_ACTIONS = 20000;
const MAX_COORD = 1e6;
const MAX_INDEX = 100000;

/** Compact form: [1, seed, pieces, picture, variant(0|1), durationMs, [[t, kind, ...args], ...]]. */
export function encodeReplay(r: JigsawReplay): string {
  const actions = r.actions.slice(0, MAX_REPLAY_ACTIONS).map(([t, a]) => actionItem(t, a));
  return JSON.stringify([1, r.seed, r.pieces, r.picture, r.variant === 'rotate' ? 1 : 0, Math.max(0, Math.round(r.durationMs)), actions]);
}

export function decodeReplay(s: string): JigsawReplay | null {
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch {
    return null;
  }
  if (!Array.isArray(raw) || raw.length !== 7 || raw[0] !== 1) return null;
  const [, seed, pieces, picture, variant, durationMs, list] = raw;
  if (!isUint(seed, 2 ** 32) || !isUint(pieces, MAX_INDEX) || pieces < 1) return null;
  if (typeof picture !== 'string' || picture.length > 2000) return null;
  if (variant !== 0 && variant !== 1) return null;
  if (!isUint(durationMs, Number.MAX_SAFE_INTEGER)) return null;
  if (!Array.isArray(list) || list.length > MAX_REPLAY_ACTIONS) return null;

  const actions: [number, JigsawAction][] = [];
  for (const item of list) {
    if (!Array.isArray(item) || !isUint(item[0], Number.MAX_SAFE_INTEGER)) return null;
    const a = parseAction(item.slice(1));
    if (!a) return null;
    actions.push([item[0], a]);
  }
  return { v: 1, seed, pieces, picture, variant: variant === 1 ? 'rotate' : 'classic', durationMs, actions };
}

/** One action in the compact wire form [t, kind, ...args] (also used for live spectating). */
export function actionItem(t: number, a: JigsawAction): (string | number)[] {
  const tt = Math.max(0, Math.round(t));
  switch (a.k) {
    case 'd':
      return [tt, 'd', a.i, a.x, a.y];
    case 'r':
      return [tt, 'r', a.i, a.r];
    case 'e':
      return [tt, 'e'];
    case 's':
      return [tt, 's', a.seed, a.n];
  }
}

/** Reads one [t, kind, ...args] item; null when it is malformed. */
export function parseActionItem(item: unknown): JigsawAction | null {
  if (!Array.isArray(item) || !isUint(item[0], Number.MAX_SAFE_INTEGER)) return null;
  return parseAction(item.slice(1));
}

/** Validates one action given as [kind, ...args]. */
function parseAction(a: unknown[]): JigsawAction | null {
  switch (a[0]) {
    case 'd':
      if (a.length !== 4 || !isUint(a[1], MAX_INDEX) || !isCoord(a[2]) || !isCoord(a[3])) return null;
      return { k: 'd', i: a[1], x: a[2], y: a[3] };
    case 'r':
      if (a.length !== 3 || !isUint(a[1], MAX_INDEX) || !isUint(a[2], 4)) return null;
      return { k: 'r', i: a[1], r: a[2] as 0 | 1 | 2 | 3 };
    case 'e':
      return a.length === 1 ? { k: 'e' } : null;
    case 's':
      if (a.length !== 3 || !isUint(a[1], 2 ** 32) || !isUint(a[2], MAX_INDEX)) return null;
      return { k: 's', seed: a[1], n: a[2] };
    default:
      return null;
  }
}

/** Integer in [0, maxExclusive). */
function isUint(v: unknown, maxExclusive: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < maxExclusive;
}

function isCoord(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < MAX_COORD;
}

/** Collects timestamped actions while a game is played. */
export class JigsawRecorder {
  private start = Date.now();
  readonly actions: [number, JigsawAction][] = [];

  /** Resets the clock (call when the game actually starts). */
  restart(): void {
    this.start = Date.now();
    this.actions.length = 0;
  }

  record(a: JigsawAction): void {
    if (this.actions.length < MAX_REPLAY_ACTIONS) this.actions.push([Date.now() - this.start, a]);
  }

  build(meta: Pick<JigsawReplay, 'seed' | 'pieces' | 'picture' | 'variant'>): JigsawReplay {
    return { v: 1, ...meta, durationMs: Date.now() - this.start, actions: this.actions.slice() };
  }
}
