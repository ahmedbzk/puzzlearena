import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUNDLES, bundleOnSale, bundlePrice, gemWorth } from './bundles';
import { CATALOG, SEASON_ONLY_IDS, isFreeItem } from './catalog';

describe('item bundles', () => {
  const byId = new Map(CATALOG.map((i) => [i.id, i]));

  it('default bundles hold 2-8 real, paid, sellable items and cost less than the items one by one', () => {
    for (const b of BUNDLES) {
      assert.ok(/^bundle-[a-z0-9-]{2,25}$/.test(b.id), b.id);
      assert.ok(b.itemIds.length >= 2 && b.itemIds.length <= 8, b.id);
      let worth = 0;
      for (const id of b.itemIds) {
        const item = byId.get(id);
        assert.ok(item, `${b.id}: ${id} missing from the catalogue`);
        assert.ok(!isFreeItem(item), `${b.id}: ${id} is free`);
        assert.ok(!SEASON_ONLY_IDS.has(id), `${b.id}: ${id} is a season reward`);
        worth += gemWorth({ price: item.price, gemPrice: item.gemPrice ?? null });
      }
      assert.ok(b.gems < worth, `${b.id}: ${b.gems} >= ${worth}`);
    }
  });

  it('owned items come off the price at the bundle discount', () => {
    assert.equal(bundlePrice(135, 202, 202), 135);
    assert.equal(bundlePrice(135, 202, 0), 0);
    assert.equal(bundlePrice(135, 202, 101), 68);
    assert.equal(bundlePrice(15, 25, 1), 1);
  });

  it('gold-only items count 20 gold per gem', () => {
    assert.equal(gemWorth({ price: 150, gemPrice: null }), 8);
    assert.equal(gemWorth({ price: 0, gemPrice: 60 }), 60);
  });

  it('a bundle is on sale only inside its dates and while active', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    const base = { id: 'bundle-x', name: { tr: 'X' }, description: { tr: '' }, itemIds: ['a', 'b'], gems: 5, active: true };
    assert.equal(bundleOnSale(base, now), true);
    assert.equal(bundleOnSale({ ...base, active: false }, now), false);
    assert.equal(bundleOnSale({ ...base, startsAt: '2026-12-21T00:00:00Z' }, now), false);
    assert.equal(bundleOnSale({ ...base, endsAt: '2026-12-20T11:00:00Z' }, now), false);
    assert.equal(bundleOnSale({ ...base, startsAt: '2026-12-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' }, now), true);
  });
});
