import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ENERGY_MAX, ENERGY_OFFERS, ENERGY_REGEN_MS, addEnergy, energyView, settleEnergy, spendEnergy, trDay } from './energy';
import { GAMES, coinsForResult } from './progression';

const H = 60 * 60 * 1000;
/** 2026-12-02 10:00 Turkey time. */
const T0 = new Date('2026-12-02T07:00:00Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const fresh = { energy: ENERGY_MAX, at: T0, day: trDay(T0) };

describe('energy', () => {
  it('a new player has 5 and spends one per rewarded match', () => {
    let s = fresh;
    for (let i = 0; i < ENERGY_MAX; i++) {
      const r = spendEnergy(s, T0);
      assert.equal(r.rewarded, true);
      s = r.state;
    }
    assert.equal(s.energy, 0);
    const sixth = spendEnergy(s, T0);
    assert.equal(sixth.rewarded, false, 'with no energy the match is practice');
    assert.equal(sixth.state.energy, 0);
  });

  it('regenerates +1 every 2 hours, counted from the first spend', () => {
    const { state } = spendEnergy(fresh, T0);
    assert.equal(settleEnergy(state, at(ENERGY_REGEN_MS - 1)).energy, ENERGY_MAX - 1);
    assert.equal(settleEnergy(state, at(ENERGY_REGEN_MS)).energy, ENERGY_MAX);
  });

  it('keeps the partial time towards the next +1', () => {
    let s = { energy: 0, at: T0, day: trDay(T0) };
    s = settleEnergy(s, at(2.5 * H));
    assert.equal(s.energy, 1);
    assert.equal(settleEnergy(s, at(4 * H)).energy, 2, '1.5 h left over + 2 h → one more at 4 h');
  });

  it('never regenerates above the max', () => {
    const s = { energy: 4, at: T0, day: trDay(T0) };
    assert.equal(settleEnergy(s, at(20 * H)).energy, ENERGY_MAX);
  });

  it('tops up to the max at Turkey midnight', () => {
    const s = { energy: 0, at: at(13 * H), day: trDay(T0) }; // 23:00 TR
    const next = settleEnergy(s, at(14 * H + 60_000)); // 00:01 TR next day
    assert.equal(next.energy, ENERGY_MAX);
    assert.notEqual(next.day, s.day);
  });

  it('energy held above the max is trimmed to it', () => {
    const s = { energy: 12, at: T0, day: '2026-12-01' };
    assert.equal(settleEnergy(s, T0).energy, ENERGY_MAX);
  });

  it('bought or gifted energy never goes above the max', () => {
    assert.equal(addEnergy(fresh, 5, T0).energy, ENERGY_MAX);
    assert.equal(addEnergy({ ...fresh, energy: 1 }, 2, T0).energy, 3);
    assert.equal(addEnergy({ ...fresh, energy: 3 }, 5, T0).energy, ENERGY_MAX);
  });

  it('view tells when the next point comes', () => {
    const { state } = spendEnergy(fresh, T0);
    const v = energyView(state, T0);
    assert.equal(v.current, ENERGY_MAX - 1);
    assert.equal(v.nextAt, T0.getTime() + ENERGY_REGEN_MS);
    assert.equal(energyView(fresh, T0).nextAt, null);
  });

  it('buying energy with gold can never pay for itself (no gold loop)', () => {
    // The most gold one forgeable (client-submitted, unranked) match can pay.
    let best = 0;
    for (const g of GAMES) for (const mode of g.modes) best = Math.max(best, coinsForResult(mode, 1, true, false));
    assert.ok(best < ENERGY_OFFERS.coins.coins, `best match pays ${best}, energy costs ${ENERGY_OFFERS.coins.coins}`);
  });
});
