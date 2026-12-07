import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MIN_MS_PER_STEP, speedSlackMs } from './arena.config';
import { Participant, Room, RoomHost, RoomSettings, compareRace, progressOf } from './room';

function fakeHost() {
  const sent: { event: string; payload: unknown }[] = [];
  const host: RoomHost = {
    broadcast: (_r, event, payload) => sent.push({ event, payload }),
    send: () => undefined,
    toSocket: () => undefined,
    finished: () => undefined,
    closed: () => undefined,
  };
  return { host, sent };
}

const SETTINGS: RoomSettings = { party: 'private', mode: 24, variant: 'classic', picture: 'sunset', sabotage: false, maxPlayers: 8 };

function makeRoom(kind: Room['kind'], humans: number) {
  const { host, sent } = fakeHost();
  const room = new Room('r1', kind, 'jigsaw', { ...SETTINGS }, false, host);
  for (let i = 1; i <= humans; i++) room.addHuman({ id: i, name: `p${i}`, avatar: '🙂', emotes: new Set(['👍']) }, `s${i}`, '#fff');
  return { room, sent };
}

/** Starts the room and skips the countdown; `elapsedMs` = how long the round has been running. */
function playing(room: Room, elapsedMs: number) {
  room.start();
  room.phase = 'playing';
  room.roundStartsAt = Date.now() - elapsedMs;
}

describe('arena room', () => {
  it('rate-limits emotes (burst of 3)', () => {
    const { room, sent } = makeRoom('quick', 1);
    for (let i = 0; i < 6; i++) room.emote(1, '👍');
    assert.equal(sent.filter((s) => s.event === 'match:emote').length, 3);
    room.dispose();
  });

  it('competitive modes: no watching rivals while still racing', () => {
    const { room } = makeRoom('duel', 2);
    playing(room, 5_000);
    assert.equal(typeof room.watch(1, 's1', 'u2'), 'string');
    room.find(1)!.finishedAt = 4_000;
    assert.equal(typeof room.watch(1, 's1', 'u2'), 'object');
    room.dispose();

    const quick = makeRoom('quick', 2).room;
    playing(quick, 5_000);
    assert.equal(typeof quick.watch(1, 's1', 'u2'), 'object');
    quick.dispose();
  });

  it('royale: a player who leaves is knocked out and placed last', () => {
    const { room } = makeRoom('royale', 3);
    playing(room, 5_000);
    room.leave(2);
    const p2 = room.find(2)!;
    assert.ok(p2.knockedOut);
    assert.equal(room.standings()[2], p2);
    room.dispose();
  });

  it('breaks ties deterministically', () => {
    const { room } = makeRoom('quick', 2);
    const [a, b] = room.participants as [Participant, Participant];
    a.finishedAt = b.finishedAt = 10_000;
    a.finishStamp = 2;
    b.finishStamp = 1;
    assert.ok(compareRace(b, a) < 0);
    b.finishStamp = a.finishStamp;
    assert.ok(compareRace(a, b) < 0);
    room.dispose();
  });

  it('ignores links faster than the speed limit', () => {
    const { room } = makeRoom('quick', 1);
    playing(room, 1_000);
    const p = room.find(1)!;
    const { cols, total } = p.tracker!;
    for (let i = 0; i < p.tracker!.pieceCount; i++) {
      if ((i + 1) % cols) room.link(1, i, i + 1);
      room.link(1, i, i + cols);
    }
    const allowed = Math.floor((1_000 + speedSlackMs(total)) / MIN_MS_PER_STEP);
    assert.ok(p.tracker!.steps <= allowed);
    assert.ok(progressOf(p) < 1);
    room.dispose();
  });
});
