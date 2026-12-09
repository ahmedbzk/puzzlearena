import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ClanRuleError, canKick, chestTier, cleanClanName, cleanClanTag, nextLeader } from './clan-rules';

describe('clans', () => {
  it('cleans names and tags', () => {
    assert.equal(cleanClanName('  Yapboz   Ustaları '), 'Yapboz Ustaları');
    assert.throws(() => cleanClanName('ab'), ClanRuleError);
    assert.throws(() => cleanClanName('<script>'), ClanRuleError);
    assert.equal(cleanClanTag('pz1'), 'PZ1');
    assert.throws(() => cleanClanTag('TOOLONG'), ClanRuleError);
    assert.throws(() => cleanClanTag('çğ'), ClanRuleError);
  });

  it('only higher ranks can kick', () => {
    assert.equal(canKick('leader', 'officer'), true);
    assert.equal(canKick('officer', 'member'), true);
    assert.equal(canKick('officer', 'officer'), false);
    assert.equal(canKick('member', 'member'), false);
    assert.equal(canKick('officer', 'leader'), false);
  });

  it('picks the oldest officer, else the oldest member, as the next leader', () => {
    const d = (n: number) => new Date(2026, 0, n);
    const members = [
      { userId: 1, role: 'leader', joinedAt: d(1) },
      { userId: 2, role: 'member', joinedAt: d(2) },
      { userId: 3, role: 'officer', joinedAt: d(5) },
    ];
    assert.equal(nextLeader(members, 1)?.userId, 3);
    assert.equal(nextLeader(members.filter((m) => m.userId !== 3), 1)?.userId, 2);
    assert.equal(nextLeader([members[0]], 1), null);
  });

  it('weekly chest tiers', () => {
    assert.equal(chestTier(999), 0);
    assert.equal(chestTier(1000), 1);
    assert.equal(chestTier(3000), 2);
    assert.equal(chestTier(50_000), 3);
  });
});
