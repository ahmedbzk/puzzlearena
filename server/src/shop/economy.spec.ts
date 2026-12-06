import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { royaleRounds } from '../arena/arena.config';
import { applyCoins } from '../users/coin-ledger';
import { applyGems } from '../users/gem-ledger';
import { CATALOG, SEASON_ONLY_IDS, isFreeItem } from './catalog';
import { GEM_PACKAGES, GOLD_OFFERS } from './coin-packages';

/** Minimal stand-in for a Prisma transaction: one user and the ledger rows written. */
function fakeTx(start: { coins: number; gems: number }) {
  const user = { ...start };
  const rows: { table: string; amount: number; balanceAfter: number }[] = [];
  const field = (data: Record<string, { increment: number }>) => Object.keys(data)[0] as 'coins' | 'gems';
  const tx = {
    user: {
      updateMany: async ({ where, data }: { where: Record<string, { gte: number }>; data: Record<string, { increment: number }> }) => {
        const f = field(data);
        if (user[f] < where[f].gte) return { count: 0 };
        user[f] += data[f].increment;
        return { count: 1 };
      },
      update: async ({ data }: { data: Record<string, { increment: number }> }) => {
        const f = field(data);
        user[f] += data[f].increment;
        return user;
      },
      findUniqueOrThrow: async () => ({ ...user }),
    },
    coinTransaction: { create: async ({ data }: { data: { amount: number; balanceAfter: number } }) => rows.push({ table: 'coins', ...data }) },
    gemTransaction: { create: async ({ data }: { data: { amount: number; balanceAfter: number } }) => rows.push({ table: 'gems', ...data }) },
  };
  return { tx: tx as never, user, rows };
}

describe('ledgers', () => {
  it('spending writes a row with the balance after it', async () => {
    const { tx, user, rows } = fakeTx({ coins: 100, gems: 0 });
    const after = await applyCoins(tx, 1, -40, 'item_purchase', 'x');
    assert.equal(after, 60);
    assert.equal(user.coins, 60);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amount, -40);
    assert.equal(rows[0].balanceAfter, 60);
  });

  it('gold can never go below zero', async () => {
    const { tx, user, rows } = fakeTx({ coins: 30, gems: 0 });
    await assert.rejects(() => applyCoins(tx, 1, -31, 'item_purchase'));
    assert.equal(user.coins, 30);
    assert.equal(rows.length, 0, 'nothing is written when the payment fails');
  });

  it('gems can never go below zero', async () => {
    const { tx, user } = fakeTx({ coins: 0, gems: 9 });
    await assert.rejects(() => applyGems(tx, 1, -10, 'energy_purchase'));
    assert.equal(user.gems, 9);
  });
});

describe('catalogue rules', () => {
  const forSale = CATALOG.filter((i) => !SEASON_ONLY_IDS.has(i.id));

  it('legendary items are sold for gems only', () => {
    for (const i of forSale.filter((x) => x.rarity === 'legendary')) {
      assert.equal(i.price, 0, `${i.id} must not have a gold price`);
      assert.ok((i.gemPrice ?? 0) > 0, `${i.id} needs a gem price`);
    }
  });

  it('an item with a gem price is never free', () => {
    for (const i of CATALOG.filter((x) => x.gemPrice)) assert.equal(isFreeItem(i), false, i.id);
  });

  it('season items are never free (they must be earned)', () => {
    for (const i of CATALOG.filter((x) => SEASON_ONLY_IDS.has(x.id))) assert.equal(isFreeItem(i), false, i.id);
  });

  it('item ids are unique', () => {
    assert.equal(new Set(CATALOG.map((i) => i.id)).size, CATALOG.length);
  });

  it('gold for gems gets better on bigger offers, never worse', () => {
    const rates = GOLD_OFFERS.map((o) => o.coins / o.gems);
    for (let k = 1; k < rates.length; k++) assert.ok(rates[k] >= rates[k - 1]);
    for (const p of GEM_PACKAGES) assert.ok(p.priceCents > 0 && p.gems > 0);
  });
});

describe('royale rounds', () => {
  for (const final of [48, 80, 150]) {
    it(`${final}: six growing rounds from 16 to ${final}`, () => {
      const r = royaleRounds(final);
      assert.equal(r.length, 6);
      assert.equal(r[0], 16);
      assert.equal(r[5], final);
      for (let k = 1; k < r.length; k++) assert.ok(r[k] > r[k - 1]);
    });
  }
});
