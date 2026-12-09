import { Rng, subSeed } from '../arena/shared';

/**
 * Server copies of the client's pure board generators, so a daily result can be checked:
 *  - sudoku: src/app/games/sudoku/sudoku.ts (createSudoku and its solver)
 *  - memory: src/app/games/memory/memory-deck.ts (createDeck, pair ids only)
 * They must give exactly the same boards for the same seed: keep them in sync
 * (daily-challenge.spec.ts pins outputs computed with the client code).
 */

// ------------------------------------------------------------ sudoku

export interface SudokuPuzzle {
  /** Givens (0 = to fill). */
  puzzle: number[];
  solution: number[];
}

const rowOf = (i: number) => Math.floor(i / 9);
const colOf = (i: number) => i % 9;
const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

function solve(grid: number[], limit: number, rng?: Rng, fill = false): number {
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    if (!v) continue;
    const bit = 1 << v;
    rows[rowOf(i)] |= bit;
    cols[colOf(i)] |= bit;
    boxes[boxOf(i)] |= bit;
  }
  let count = 0;
  const work = [...grid];

  const step = (): boolean => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (work[i]) continue;
      const mask = ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]) & 0x3fe;
      const n = popcount(mask);
      if (n < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      count++;
      if (fill && count === 1) for (let i = 0; i < 81; i++) grid[i] = work[i];
      return count >= limit;
    }
    const digits: number[] = [];
    for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
    if (rng) shuffle(digits, rng);
    const r = rowOf(best);
    const c = colOf(best);
    const b = boxOf(best);
    for (const d of digits) {
      const bit = 1 << d;
      work[best] = d;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (step()) return true;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
      work[best] = 0;
    }
    return false;
  };
  step();
  return count;
}

function popcount(x: number): number {
  let n = 0;
  while (x) {
    x &= x - 1;
    n++;
  }
  return n;
}

function shuffle<T>(list: T[], rng: Rng): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Same as the client's createSudoku. */
export function createSudoku(seed: number, empty: number): SudokuPuzzle {
  for (let attempt = 0; attempt < 30; attempt++) {
    const rng = new Rng(subSeed(seed, 101 + attempt));
    const solution = new Array(81).fill(0);
    solve(solution, 1, rng, true);
    const puzzle = [...solution];
    let removed = 0;
    for (const i of shuffle([...Array(81).keys()], rng)) {
      if (removed >= empty) break;
      const keep = puzzle[i];
      puzzle[i] = 0;
      if (solve([...puzzle], 2) === 1) removed++;
      else puzzle[i] = keep;
    }
    if (removed === empty) return { puzzle, solution };
  }
  throw new Error('Sudoku üretilemedi');
}

/** A full grid with every row, column and box holding 1..9 once, keeping all givens. */
export function isSolvedSudoku(puzzle: number[], grid: unknown): boolean {
  if (!Array.isArray(grid) || grid.length !== 81) return false;
  if (!grid.every((v) => Number.isInteger(v) && v >= 1 && v <= 9)) return false;
  for (let i = 0; i < 81; i++) if (puzzle[i] && puzzle[i] !== grid[i]) return false;
  const seen = new Set<string>();
  for (let i = 0; i < 81; i++) {
    const d = grid[i] as number;
    for (const key of [`r${rowOf(i)}:${d}`, `c${colOf(i)}:${d}`, `b${boxOf(i)}:${d}`]) {
      if (seen.has(key)) return false;
      seen.add(key);
    }
  }
  return true;
}

// ------------------------------------------------------------ memory

/** Deck sizes the client knows (others fall back to 16, like deckSize()). */
const DECK_CARDS = [16, 24, 36, 64];
/** The client shuffles its 32 faces first: only the number of rng calls matters here. */
const FACE_COUNT = 32;

/**
 * Face (0…31, an index into the client's FACES list) of each grid position, same as
 * the client's createDeck. Two cards match when their faces are equal. The server hands
 * a face out only when that card is turned up, so the board can't be read in advance.
 */
export function deckFaces(seed: number, cards: number): number[] {
  const n = DECK_CARDS.includes(cards) ? cards : 16;
  const rng = new Rng(subSeed(seed, 11));
  const faces = Array.from({ length: FACE_COUNT }, (_, i) => i);
  for (let i = FACE_COUNT - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [faces[i], faces[j]] = [faces[j], faces[i]];
  }
  const deck: number[] = [];
  for (let p = 0; p < n / 2; p++) deck.push(faces[p], faces[p]);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Pair id of each grid position, same order as the client's createDeck. */
export function deckPairs(seed: number, cards: number): number[] {
  const n = DECK_CARDS.includes(cards) ? cards : 16;
  const rng = new Rng(subSeed(seed, 11));
  for (let i = FACE_COUNT - 1; i > 0; i--) Math.floor(rng.next() * (i + 1));
  const deck: number[] = [];
  for (let p = 0; p < n / 2; p++) deck.push(p, p);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/**
 * Replays a memory flip log (each turn = the two card positions turned up).
 * Returns the number of wrong pairs, or null if the log is impossible or doesn't clear the board.
 */
export function replayMemory(pairs: number[], flips: unknown): { turns: number; mistakes: number } | null {
  if (!Array.isArray(flips)) return null;
  const cards = pairs.length;
  // Even an unlucky player needs far fewer turns than this.
  if (flips.length < cards / 2 || flips.length > cards * 8) return null;
  const matched = new Set<number>();
  let mistakes = 0;
  for (const turn of flips) {
    if (!Array.isArray(turn) || turn.length !== 2) return null;
    const [a, b] = turn;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b) return null;
    if (a < 0 || b < 0 || a >= cards || b >= cards || matched.has(a) || matched.has(b)) return null;
    if (pairs[a] === pairs[b]) matched.add(a).add(b);
    else mistakes++;
  }
  if (matched.size !== cards) return null;
  return { turns: flips.length, mistakes };
}

/**
 * Günün Oyunu memory: everyone plays the same deck size on the same day, but each player's
 * cards are laid out differently (so positions can't be shared).
 */
export function memoryFaces(daySeed: number, cards: number, userId: number): number[] {
  return deckFaces((Math.imul(daySeed ^ 0x5bd1e995, 0x27d4eb2d) + userId * 0x165667b1) >>> 0, cards);
}
