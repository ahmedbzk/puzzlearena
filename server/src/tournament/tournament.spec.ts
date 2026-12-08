import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { placementPoints, tournamentWindow } from './tournament-rules';
import { plausibleJoins } from '../daily-challenge/daily-challenge.rules';

describe('saturday tournament', () => {
  it('is live on Saturday (Turkey time) and points to last week', () => {
    // 2026-12-12 is a Saturday; 10:00 TR = 07:00 UTC.
    const w = tournamentWindow(new Date('2026-12-12T07:00:00Z'));
    assert.equal(w.day, '2026-12-12');
    assert.equal(w.live, true);
    assert.equal(w.last, '2026-12-05');
    assert.equal(w.startsAt.toISOString(), '2026-12-11T21:00:00.000Z');
    assert.equal(w.endsAt.toISOString(), '2026-12-12T21:00:00.000Z');
  });

  it('waits for the next Saturday on other days', () => {
    // Wednesday 2026-12-09; Saturday 23:30 TR already counts as Sunday's "next" week.
    const w = tournamentWindow(new Date('2026-12-09T12:00:00Z'));
    assert.equal(w.day, '2026-12-12');
    assert.equal(w.live, false);
    assert.equal(w.last, '2026-12-05');
    const sunday = tournamentWindow(new Date('2026-12-12T21:30:00Z'));
    assert.equal(sunday.day, '2026-12-19');
    assert.equal(sunday.last, '2026-12-12');
  });

  it('scores by place', () => {
    assert.deepEqual([1, 2, 3, 4, 8].map(placementPoints), [10, 6, 4, 1, 1]);
  });
});

describe('daily jigsaw proof', () => {
  const steady = (n: number, gap: number) => Array.from({ length: n }, (_, i) => 2000 + i * gap);
  it('accepts a normal solve', () => {
    assert.equal(plausibleJoins(steady(47, 1800), 48, 2000 + 47 * 1800 + 500), true);
  });
  it('refuses a missing, short or bunched log', () => {
    assert.equal(plausibleJoins(undefined, 48, 100_000), false);
    assert.equal(plausibleJoins(steady(10, 1800), 48, 100_000), false);
    assert.equal(plausibleJoins(steady(47, 20), 48, 100_000), false);
    assert.equal(plausibleJoins([...steady(46, 1800), 1000], 48, 100_000), false);
    assert.equal(plausibleJoins(steady(47, 1800), 48, 10_000), false);
  });
});
