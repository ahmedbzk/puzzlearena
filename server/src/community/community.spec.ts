import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { usernameBase } from '../auth/social';
import { maskEmail } from '../mail/mailer.service';
import { ACHIEVEMENTS, reachedTiers, tierReward } from './achievements';

describe('social sign-up names', () => {
  it('turns a display name into a valid username', () => {
    assert.equal(usernameBase('Ahmet Can Öztürk'), 'AhmetCanOzturk');
    assert.equal(usernameBase('Şule'), 'Sule');
    assert.match(usernameBase('李'), /^oyuncu/);
    for (const n of ['a', 'Çok uzun bir isim soyisim burada', '!!!']) assert.match(usernameBase(n), /^[a-zA-Z0-9]{3,20}$/);
  });

  it('masks e-mails in the log', () => {
    assert.equal(maskEmail('ahmet@gmail.com'), 'a***@gmail.com');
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
