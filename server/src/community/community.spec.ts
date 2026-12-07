import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { makeRecoveryCode, normalizeCode } from '../auth/recovery-code';
import { ACHIEVEMENTS, reachedTiers, tierReward } from './achievements';

describe('recovery code', () => {
  it('looks like XXXX-XXXX-XXXX without look-alike characters', () => {
    for (let i = 0; i < 200; i++) {
      const c = makeRecoveryCode();
      assert.match(c, /^[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/);
    }
  });

  it('ignores case, spaces and dashes when typed back', () => {
    assert.equal(normalizeCode(' k7qm-2xhp rw4c '), 'K7QM2XHPRW4C');
  });

  it('codes are not repeated', () => {
    const seen = new Set(Array.from({ length: 500 }, makeRecoveryCode));
    assert.equal(seen.size, 500);
  });
});

describe('achievements', () => {
  it('ids are unique and tiers rise', () => {
    assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) for (let i = 1; i < a.tiers.length; i++) assert.ok(a.tiers[i] > a.tiers[i - 1], a.id);
  });

  it('counts reached tiers at the exact target', () => {
    const def = { id: 't', metric: 'wins' as const, tiers: [5, 25, 100] };
    assert.equal(reachedTiers(def, 0), 0);
    assert.equal(reachedTiers(def, 4), 0);
    assert.equal(reachedTiers(def, 5), 1);
    assert.equal(reachedTiers(def, 99), 2);
    assert.equal(reachedTiers(def, 10_000), 3);
  });

  it('rewards grow with the tier and never go negative', () => {
    let last = 0;
    for (let i = 0; i < 7; i++) {
      const r = tierReward(i);
      assert.ok(r.coins >= last && r.gems >= 0);
      last = r.coins;
    }
  });
});
