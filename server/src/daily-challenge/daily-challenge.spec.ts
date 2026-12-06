import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dailyChallengeFor, rankReward } from './daily-challenge.rules';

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

  it('rewards the top ranks and the faster half', () => {
    assert.deepEqual(rankReward(1, 40), { coins: 500, gems: 10 });
    assert.deepEqual(rankReward(3, 40), { coins: 200, gems: 3 });
    assert.deepEqual(rankReward(10, 40), { coins: 100, gems: 0 });
    assert.deepEqual(rankReward(20, 40), { coins: 50, gems: 0 });
    assert.deepEqual(rankReward(21, 40), { coins: 0, gems: 0 });
    // Ties share the better rank, so two "1st" players both get the top reward.
    assert.deepEqual(rankReward(1, 1), { coins: 500, gems: 10 });
  });
});
