import { SUDOKU_LEVELS, createSudoku, peers } from './sudoku';

describe('createSudoku', () => {
  for (const level of SUDOKU_LEVELS) {
    it(`${level.name}: valid, exactly ${level.empty} empty cells, same seed → same board`, () => {
      const a = createSudoku(424242, level.empty);
      const b = createSudoku(424242, level.empty);
      expect(a.puzzle).toEqual(b.puzzle);
      expect(a.puzzle.filter((v) => v === 0).length).toBe(level.empty);
      for (let i = 0; i < 81; i++) {
        if (a.puzzle[i]) expect(a.puzzle[i]).toBe(a.solution[i]);
        for (const p of peers(i)) expect(a.solution[p]).not.toBe(a.solution[i]);
      }
    });
  }

  it('different seeds give different boards', () => {
    expect(createSudoku(1, 45).puzzle).not.toEqual(createSudoku(2, 45).puzzle);
  });
});
