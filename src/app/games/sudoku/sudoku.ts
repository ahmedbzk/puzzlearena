import { localized } from '../../core/i18n/i18n.service';
import { Rng, subSeed } from '../jigsaw/core/rng';

/**
 * Seeded sudoku: the same seed and level give everyone the same board, with exactly
 * one solution. Cells are 0..80 row by row; 0 means empty.
 */
export interface SudokuPuzzle {
  /** Givens (0 = to fill). */
  puzzle: number[];
  solution: number[];
}

export interface SudokuLevel {
  /** Cells to fill; also the match "mode" stored on the server. */
  empty: number;
  name: string;
  hint: string;
  /** Bots need longer per cell on harder boards. */
  botPace: number;
}

/** Few modes on purpose: three difficulties. */
export const SUDOKU_LEVELS: SudokuLevel[] = (
  [
  { empty: 35, name: 'Kolay', hint: '~4 dk', botPace: 1 },
  { empty: 45, name: 'Orta', hint: '~8 dk', botPace: 1.45 },
  { empty: 52, name: 'Zor', hint: '~12 dk', botPace: 1.9 },
  ] as SudokuLevel[]
).map((l) => localized(l, { name: `sudokuLevel.${l.empty}.name`, hint: `sudokuLevel.${l.empty}.hint` }));

export function sudokuLevel(empty: number): SudokuLevel {
  return SUDOKU_LEVELS.find((l) => l.empty === empty) ?? SUDOKU_LEVELS[0];
}

export const rowOf = (i: number) => Math.floor(i / 9);
export const colOf = (i: number) => i % 9;
export const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

/** Cells sharing a row, column or box with cell i (not i itself). */
export function peers(i: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < 81; j++) {
    if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) out.push(j);
  }
  return out;
}

/**
 * Counts solutions up to `limit` (bitmask backtracking, most constrained cell first).
 * Fills `grid` with the first solution found when `fill` is set.
 */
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
    // Most constrained empty cell.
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

/** A full random grid, then givens removed one by one while the solution stays unique. */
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
