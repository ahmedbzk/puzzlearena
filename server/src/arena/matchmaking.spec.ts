import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formGroups, rankGap } from './matchmaking';

const w = (id: number, rating: number | undefined, waitedS: number) => ({ id, rating, joinedAt: 100_000 - waitedS * 1000 });
const ids = (groups: { id: number }[][]) => groups.map((g) => g.map((x) => x.id).sort((a, b) => a - b));
const NOW = 100_000;

describe('ranked matchmaking', () => {
  it('window grows with waiting and opens fully after a minute', () => {
    assert.equal(rankGap(0), 150);
    assert.equal(rankGap(10_000), 300);
    assert.equal(rankGap(50_000), 600);
    assert.equal(rankGap(60_000), Infinity);
  });

  it('a full 2-player match only pairs close ratings', () => {
    const q = [w(1, 1000, 1), w(2, 1500, 1), w(3, 1080, 0)];
    assert.deepEqual(ids(formGroups(q, NOW, 2, 2, 20_000)), [[1, 3]]);
  });

  it('far apart players wait until their windows meet', () => {
    const q = [w(1, 1000, 5), w(2, 1400, 5)];
    assert.deepEqual(formGroups(q, NOW, 2, 2, 20_000), []);
    const later = [w(1, 1000, 20), w(2, 1400, 20)]; // window 450 each
    assert.deepEqual(ids(formGroups(later, NOW, 2, 2, 20_000)), [[1, 2]]);
  });

  it('a group of four must all fit each other', () => {
    const q = [w(1, 1000, 25), w(2, 1100, 25), w(3, 1450, 25), w(4, 1050, 25)];
    // 1450 is within 1000's window (525) but not wanted when closer players fill the room.
    assert.deepEqual(ids(formGroups(q, NOW, 3, 2, 20_000)), [[1, 2, 4]]);
  });

  it('unranked queues keep first-come order', () => {
    const q = [w(1, undefined, 3), w(2, undefined, 2), w(3, undefined, 1)];
    assert.deepEqual(ids(formGroups(q, NOW, 2, 1, 10_000)), [[1, 2]]);
    assert.deepEqual(formGroups([w(1, undefined, 3)], NOW, 2, 1, 10_000), []);
    assert.deepEqual(ids(formGroups([w(1, undefined, 11)], NOW, 2, 1, 10_000)), [[1]]);
  });
});
