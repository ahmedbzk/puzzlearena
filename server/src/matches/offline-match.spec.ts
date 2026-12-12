import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { deckFaces } from '../daily-challenge/board-gen';
import { BOT_TUNING, BotRace, botRewardScale, offlineBotRace } from './bot-race';
const OFFLINE_BOT_SPEED = BOT_TUNING.jigsaw.levels;
import { Flip, addFlip, boardCleared, flipState } from './memory-flips';
import { wallClockMs } from './match-time';

/** Positions of each face's two cards. */
function pairsOf(faces: number[]): [number, number][] {
  const seen = new Map<number, number>();
  const out: [number, number][] = [];
  faces.forEach((f, i) => {
    if (seen.has(f)) out.push([seen.get(f)!, i]);
    else seen.set(f, i);
  });
  return out;
}

describe('bot matches decided by the server', () => {
  it('replays the same bot race however often the screen updated', () => {
    const speeds = [OFFLINE_BOT_SPEED.easy, OFFLINE_BOT_SPEED.hard, OFFLINE_BOT_SPEED.expert];
    const once = new BotRace(4242, 47, 3, 1, speeds);
    once.update(10 * 60_000);
    const ticking = new BotRace(4242, 47, 3, 1, speeds);
    for (let t = 0; t <= 10 * 60_000; t += 97) ticking.update(t);
    assert.deepEqual(
      ticking.racers.map((r) => r.finishedAt),
      once.racers.map((r) => r.finishedAt),
    );
    assert.ok(once.racers.every((r) => r.finishedAt !== null));
    // The lobby difficulty matters: an expert beats the same seat played easy.
    const easy = new BotRace(4242, 47, 3, 1, [OFFLINE_BOT_SPEED.easy, OFFLINE_BOT_SPEED.easy, OFFLINE_BOT_SPEED.easy]);
    easy.update(10 * 60_000);
    assert.ok(once.racers[2].finishedAt! < easy.racers[2].finishedAt!);
  });

  it('pays less for weak or few bots', () => {
    assert.equal(botRewardScale(['normal', 'normal', 'normal']), 1);
    assert.ok(botRewardScale(['easy']) < 0.5);
    assert.ok(botRewardScale(['expert', 'expert', 'expert']) > 1);
  });
});

describe('memory flips revealed by the server', () => {
  const faces = deckFaces(99, 16);
  const pairs = pairsOf(faces);

  it('clears the board only with every pair turned up, counting wrong turns', () => {
    const log: Flip[] = [];
    let t = 0, s = 1_000_000;
    const flip = (c: number) => {
      t += 900;
      s += 900;
      return addFlip(faces, log, c, t, s);
    };
    const [p0, p1] = pairs;
    assert.equal(flip(p0[0]), null);
    assert.equal(flip(p0[0]), 'Bu kart zaten açık.');
    assert.equal(flip(p1[0]), null); // wrong pair
    for (const [a, b] of pairs) {
      assert.equal(flip(a), null);
      assert.equal(flip(b), null);
    }
    assert.ok(boardCleared(faces, log));
    assert.deepEqual({ turns: flipState(faces, log).turns, mistakes: flipState(faces, log).mistakes }, { turns: 9, mistakes: 1 });
    assert.equal(addFlip(faces, log, p0[0], t + 900, s + 900), 'Bu kart zaten eşleşti.');
  });

  it("refuses a client clock running faster than the server's", () => {
    const log: Flip[] = [];
    assert.equal(addFlip(faces, log, pairs[0][0], 1000, 50_000), null);
    // 30 s later on the client, but only 1 s passed on the server.
    assert.equal(addFlip(faces, log, pairs[0][1], 31_000, 51_000), 'Geçersiz süre.');
    // Two clicks 20 ms apart: no human does that.
    assert.equal(addFlip(faces, log, pairs[0][1], 1020, 51_000), 'Geçersiz süre.');
    assert.equal(addFlip(faces, log, pairs[0][1], 1400, 51_000), null);
    assert.ok(!boardCleared(faces, log));
  });
});

describe('reported time vs real time', () => {
  it('takes sudoku penalty seconds out before the wall-clock checks', () => {
    // 4 wrong digits: 145 s on the clock is ~105 s of real play.
    assert.equal(wallClockMs('sudoku', 145_000, 4), 105_000);
    assert.equal(wallClockMs('sudoku', 145_000), 145_000);
    assert.equal(wallClockMs('sudoku', 5_000, 3), 0);
    // Other games have no penalty clock.
    assert.equal(wallClockMs('jigsaw', 145_000, 4), 145_000);
  });
});

describe('bot pace per level', () => {
  /** Average finish (s) of many bots of one level. */
  function meanFinish(game: string, mode: number, steps: number, level: 'easy' | 'normal' | 'hard' | 'expert'): number {
    let sum = 0;
    let n = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const race = offlineBotRace(game, seed * 7919, steps, mode, [level, level, level]);
      race.update(1e9);
      for (const b of race.racers) (sum += b.finishedAt!), n++;
    }
    return sum / n / 1000;
  }
  const near = (got: number, want: number) => assert.ok(Math.abs(got - want) / want < 0.06, `${got.toFixed(0)} s, wanted ~${want} s`);

  it('jigsaw 24 pieces: easy 3:00, normal 2:12, hard 1:30, expert 1:06', () => {
    near(meanFinish('jigsaw', 24, 23, 'easy'), 180);
    near(meanFinish('jigsaw', 24, 23, 'normal'), 132);
    near(meanFinish('jigsaw', 24, 23, 'hard'), 90);
    near(meanFinish('jigsaw', 24, 23, 'expert'), 66);
  });

  it('easy sudoku takes twice as long', () => {
    near(meanFinish('sudoku', 35, 35, 'normal'), 264);
    near(meanFinish('sudoku', 35, 35, 'hard'), 180);
  });
});
