import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSudoku, deckPairs, isSolvedSudoku, replayMemory } from './board-gen';
import { LATE_FINISH_MS, MAX_RUN_MS, claimableAt, dailyChallengeFor, finishDeadline, minTimeMs, rankReward } from './daily-challenge.rules';

describe('günün oyunu', () => {
  it('is the same for everyone on a day and changes between days', () => {
    assert.deepEqual(dailyChallengeFor('2026-12-06'), dailyChallengeFor('2026-12-06'));
    assert.notEqual(dailyChallengeFor('2026-12-06').seed, dailyChallengeFor('2026-12-07').seed);
  });

  it('picks every game over a month, with a picture only for jigsaw', () => {
    const seen = new Set<string>();
    for (let d = 1; d <= 30; d++) {
      const c = dailyChallengeFor(`2026-11-${String(d).padStart(2, '0')}`);
      seen.add(c.game);
      assert.equal(c.picture === null, c.game !== 'jigsaw');
      assert.ok(c.seed > 0 && c.seed < 2 ** 31);
    }
    assert.deepEqual([...seen].sort(), ['jigsaw', 'memory', 'sudoku']);
  });

  it('rotates: each game once every 3 days, never the same two days running', () => {
    const day = (i: number) => new Date(Date.UTC(2026, 11, 11 + i)).toISOString().slice(0, 10);
    // 11 Dec (old pick) was memory; the rotation starting on 12 Dec must not repeat it.
    assert.equal(dailyChallengeFor(day(0)).game, 'memory');
    const counts: Record<string, number> = {};
    for (let i = 1; i <= 600; i++) {
      const g = dailyChallengeFor(day(i)).game;
      assert.notEqual(g, dailyChallengeFor(day(i - 1)).game, day(i));
      counts[g] = (counts[g] ?? 0) + 1;
    }
    for (const n of Object.values(counts)) assert.ok(n >= 199 && n <= 201, String(n));
  });

  it('rewards the top ranks and the faster half', () => {
    assert.deepEqual(rankReward(1, 40), { coins: 500, gems: 10 });
    assert.deepEqual(rankReward(3, 40), { coins: 200, gems: 3 });
    assert.deepEqual(rankReward(10, 40), { coins: 100, gems: 0 });
    assert.deepEqual(rankReward(20, 40), { coins: 50, gems: 0 });
    assert.deepEqual(rankReward(21, 40), { coins: 0, gems: 0 });
    assert.deepEqual(rankReward(1, 10), { coins: 500, gems: 10 });
    // A small field pays a share: alone, 1st place is a tenth of the full prize.
    assert.deepEqual(rankReward(1, 1), { coins: 50, gems: 1 });
    assert.deepEqual(rankReward(2, 5), { coins: 150, gems: 2 });
  });
});

/** Boards made by the client code (src/app/games/sudoku/sudoku.ts, memory/memory-deck.ts) for these seeds. */
const CLIENT_SUDOKU: Record<number, [string, string]> = {
  1: ['370000108000342005000700043085030290210090350940050076437080510160503087528170639', '374965128891342765652718943785436291216897354943251876437689512169523487528174639'],
  42: ['350420601000170090916300427489057100001003800200608904198002040745061230632000700', '357429681824176395916385427489257163561943872273618954198732546745861239632594718'],
  123456789: ['743015002080206300126030590010000968892701050360008271974000000030009006651047829', '743915682589276314126834597417523968892761453365498271974682135238159746651347829'],
  2147483647: ['003679400507014000004235067679580004280461700030792650796058200002000306308026000', '823679415567814932914235867679583124285461793431792658796358241152947386348126579'],
};
const CLIENT_MEMORY: Record<number, string> = {
  1: '9,11,0,10,17,2,0,5,4,15,5,12,14,10,7,4,16,13,6,15,11,8,3,3,12,17,2,7,13,16,9,6,1,8,14,1',
  42: '8,7,5,11,0,10,0,14,2,3,13,14,15,2,16,4,7,1,4,11,3,17,16,10,5,12,17,8,6,6,13,9,15,1,9,12',
  987654: '13,2,14,6,10,17,9,1,10,0,15,17,5,5,12,0,11,7,1,6,15,16,12,13,8,4,11,4,14,9,16,3,3,2,7,8',
};

/** A perfect memory game: each pair turned up together. */
function perfectFlips(pairs: number[]): number[][] {
  const out: number[][] = [];
  const seen = new Map<number, number>();
  pairs.forEach((p, i) => (seen.has(p) ? out.push([seen.get(p)!, i]) : seen.set(p, i)));
  return out;
}

describe('günün oyunu · proof of solving', () => {
  it('builds the same sudoku as the client', () => {
    for (const [seed, [puzzle, solution]] of Object.entries(CLIENT_SUDOKU)) {
      const p = createSudoku(Number(seed), 35);
      assert.equal(p.puzzle.join(''), puzzle);
      assert.equal(p.solution.join(''), solution);
    }
  });

  it('builds the same memory deck as the client', () => {
    for (const [seed, pairs] of Object.entries(CLIENT_MEMORY)) assert.equal(deckPairs(Number(seed), 36).join(','), pairs);
  });

  it('accepts only a complete, valid sudoku that keeps the givens', () => {
    const { puzzle, solution } = createSudoku(42, 35);
    assert.ok(isSolvedSudoku(puzzle, solution));
    assert.ok(!isSolvedSudoku(puzzle, undefined));
    assert.ok(!isSolvedSudoku(puzzle, puzzle));
    assert.ok(!isSolvedSudoku(puzzle, solution.slice(0, 80)));
    // Swapping two digits in a row breaks the columns.
    const swapped = [...solution];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    assert.ok(!isSolvedSudoku(puzzle, swapped));
    // A valid sudoku that isn't this board (digits relabelled) loses the givens.
    const relabelled = solution.map((d) => (d % 9) + 1);
    assert.ok(!isSolvedSudoku(puzzle, relabelled));
    assert.ok(isSolvedSudoku(relabelled.map(() => 0), relabelled));
  });

  it('replays a memory log and counts the wrong pairs itself', () => {
    const pairs = deckPairs(42, 36);
    const perfect = perfectFlips(pairs);
    assert.deepEqual(replayMemory(pairs, perfect), { turns: 18, mistakes: 0 });

    const a = pairs.indexOf(0);
    const b = pairs.indexOf(1);
    assert.deepEqual(replayMemory(pairs, [[a, b], [b, a], ...perfect]), { turns: 20, mistakes: 2 });

    assert.equal(replayMemory(pairs, undefined), null);
    assert.equal(replayMemory(pairs, perfect.slice(1)), null, 'board not cleared');
    assert.equal(replayMemory(pairs, [...perfect, perfect[0]]), null, 'a pair matched twice');
    assert.equal(replayMemory(pairs, [[a, a], ...perfect]), null, 'same card twice');
    assert.equal(replayMemory(pairs, [[a, 99], ...perfect]), null, 'off the board');
    assert.equal(replayMemory(pairs, [...Array(36 * 8).fill([a, b]), ...perfect]), null, 'implausibly long');
  });
});

describe('günün oyunu · timing', () => {
  it('has a fastest believable time for every daily board', () => {
    const jigsaw = minTimeMs('jigsaw', 48);
    const sudoku = minTimeMs('sudoku', 35);
    const memory = minTimeMs('memory', 36);
    for (const ms of [jigsaw, sudoku, memory]) assert.ok(ms >= 20_000 && ms <= 90_000, String(ms));
    assert.ok(minTimeMs('memory', 36, 10) > memory, 'wrong pairs lock the board');
  });

  it('closes a day half an hour after its midnight (Turkey time)', () => {
    // 2026-12-06 ends at 2026-12-06T21:00Z.
    assert.equal(claimableAt('2026-12-06'), Date.parse('2026-12-06T21:00:00Z') + LATE_FINISH_MS);
    const late = Date.parse('2026-12-06T20:59:00Z');
    assert.equal(finishDeadline('2026-12-06', late), claimableAt('2026-12-06'));
    const morning = Date.parse('2026-12-06T06:00:00Z');
    assert.equal(finishDeadline('2026-12-06', morning), morning + MAX_RUN_MS);
  });
});
