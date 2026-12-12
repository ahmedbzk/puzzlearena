import { MemorySteps, SudokuSteps } from './games';
import { createSudoku, deckFaces, deckPairs } from '../daily-challenge/board-gen';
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

  it('every mode: no watching rivals while still racing', () => {
    const { room } = makeRoom('duel', 2);
    playing(room, 5_000);
    assert.equal(typeof room.watch(1, 's1', 'u2'), 'string');
    room.find(1)!.finishedAt = 4_000;
    assert.equal(typeof room.watch(1, 's1', 'u2'), 'object');
    room.dispose();

    const quick = makeRoom('quick', 2).room;
    playing(quick, 5_000);
    try {
      assert.equal(typeof quick.watch(1, 's1', 'u2'), 'string');
    } finally {
      quick.dispose();
    }
  });

  it('team match (2v2): auto teams, the first full team wins, both winners share 1st place', () => {
    const { host } = fakeHost();
    const room = new Room('t1', 'private', 'jigsaw', { ...SETTINGS, party: 'teams', maxPlayers: 4 }, false, host);
    for (let i = 1; i <= 4; i++) room.addHuman({ id: i, name: `p${i}`, avatar: '🙂', emotes: new Set() }, `s${i}`, '#fff');
    try {
      // Joiners are spread over the two teams.
      assert.deepEqual(room.participants.map((p) => p.team), [0, 1, 0, 1]);
      assert.equal(room.teamsReady, true);
      // A full team takes nobody else; moving needs a free seat.
      assert.equal(room.setTeam('u1', 1), false);
      room.kind = 'teams';
      playing(room, 60_000);
      // Teammates may watch each other, rivals may not.
      assert.equal(typeof room.watch(1, 's1', 'u3'), 'object');
      assert.equal(typeof room.watch(1, 's1', 'u2'), 'string');
      // p2 (team B) finishes first, but team A finishes both players first.
      room.find(2)!.finishedAt = 20_000;
      (room as unknown as { checkRoundOver(): void }).checkRoundOver();
      assert.equal(room.phase, 'playing', 'one player of a team is not enough');
      assert.equal(room.graceEndsAt, null, 'no grace clock in team matches');
      room.find(1)!.finishedAt = 30_000;
      room.find(3)!.finishedAt = 40_000;
      (room as unknown as { checkRoundOver(): void }).checkRoundOver();
      assert.equal(room.phase, 'ended');
      const order = room.standings();
      assert.deepEqual(order.map((p) => p.userId), [1, 3, 2, 4]);
      assert.deepEqual(order.map((p) => room.teamPlace(p)), [1, 1, 2, 2]);
    } finally {
      room.dispose();
    }
  });

  it('team match: a team whose players all left loses', () => {
    const { host } = fakeHost();
    const room = new Room('t2', 'private', 'jigsaw', { ...SETTINGS, party: 'teams', maxPlayers: 4 }, false, host);
    for (let i = 1; i <= 2; i++) room.addHuman({ id: i, name: `p${i}`, avatar: '🙂', emotes: new Set() }, `s${i}`, '#fff');
    room.addBots(4);
    try {
      assert.deepEqual(room.participants.map((p) => p.team), [0, 1, 0, 1]);
      room.kind = 'teams';
      playing(room, 10_000);
      room.leave(2);
      room.find(1)!.finishedAt = 9_000;
      (room as unknown as { checkRoundOver(): void }).checkRoundOver();
      // Team B still has its bot racing, so the match goes on until a team is done.
      assert.equal(room.phase, 'playing');
    } finally {
      room.dispose();
    }
  });

  it('closes a 4-player race once 3 have finished', () => {
    const { room } = makeRoom('quick', 4);
    playing(room, 60_000);
    try {
      for (const id of [1, 2, 3]) room.find(id)!.finishedAt = 30_000 + id;
      (room as unknown as { checkRoundOver(): void }).checkRoundOver();
      assert.equal(room.phase, 'ended');
    } finally {
      room.dispose();
    }
  });

  it('starts the others\' clock when the first player finishes', () => {
    const { room, sent } = makeRoom('quick', 3);
    playing(room, 100_000);
    try {
      assert.equal(room.graceEndsAt, null);
      (room as unknown as { markFinished(p: unknown, ms: number): void }).markFinished(room.find(1)!, 100_000);
      // 60 % of the winner's time, at least 45 s.
      const left = room.graceEndsAt! - Date.now();
      assert.ok(left > 59_000 && left <= 60_000, 'grace ' + left);
      const ev = sent.find((s) => s.event === 'match:finished')!;
      assert.equal((ev.payload as { endsAt: number }).endsAt, room.graceEndsAt);
      assert.equal(room.phase, 'playing');
    } finally {
      room.dispose();
    }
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
    const { cols, total } = p.tracker as unknown as { cols: number; total: number };
    for (let i = 0; i < p.tracker!.pieceCount; i++) {
      if ((i + 1) % cols) room.link(1, i, i + 1);
      room.link(1, i, i + cols);
    }
    const allowed = Math.floor((1_000 + speedSlackMs(total)) / MIN_MS_PER_STEP);
    assert.ok(p.tracker!.steps <= allowed);
    assert.ok(progressOf(p) < 1);
    room.dispose();
  });

  it('counts sudoku cells and memory pairs as steps', () => {
    const sud = new SudokuSteps(1234, 35);
    assert.equal(sud.total, 35);
    const s = createSudoku(1234, 35);
    const blanks = s.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    const wrong = (s.solution[blanks[0]] % 9) + 1;
    assert.equal(sud.apply(blanks[0], wrong), 0);
    assert.equal(sud.mistakes, 1);
    assert.equal(sud.apply(blanks[0], s.solution[blanks[0]]), 1);
    assert.equal(sud.apply(blanks[0], s.solution[blanks[0]]), 0, 'same cell twice');
    for (const i of blanks) sud.apply(i, s.solution[i]);
    assert.ok(sud.done);

    const mem = new MemorySteps(99, 16);
    const pairs = deckPairs(99, 16);
    assert.equal(mem.total, 8);
    const a = 0;
    const b = pairs.findIndex((p, i) => i !== a && p === pairs[a]);
    const c = pairs.findIndex((p) => p !== pairs[a]);
    assert.equal(mem.apply(a, c), 0);
    assert.equal(mem.mistakes, 1);
    assert.equal(mem.apply(a, b), 1);
    assert.equal(mem.apply(a, b), 0, 'pair already found');
    for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) if (pairs[i] === pairs[j]) mem.apply(i, j);
    assert.ok(mem.done);
  });

  it('reveals memory cards one flip at a time and decides the turn on the second card', () => {
    const pairs = deckPairs(7, 16);
    const faces = deckFaces(7, 16);
    // Same deck as the client: equal faces exactly where the pair ids are equal.
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) assert.equal(faces[i] === faces[j], pairs[i] === pairs[j]);
    const mem = new MemorySteps(7, 16);
    const a = 0;
    const b = pairs.findIndex((p, i) => i !== a && p === pairs[a]);
    const c = pairs.findIndex((p) => p !== pairs[a]);
    const first = mem.flip(a);
    assert.deepEqual(first, { face: faces[a], pair: null, gained: 0 });
    assert.equal(mem.flip(a), 'Bu kart zaten açık.');
    assert.deepEqual(mem.flip(c), { face: faces[c], pair: [a, c], gained: 0 });
    assert.equal(mem.mistakes, 1);
    mem.flip(a);
    assert.ok(mem.completesPair(b));
    assert.deepEqual(mem.flip(b), { face: faces[b], pair: [a, b], gained: 1 });
    assert.equal(mem.flip(b), 'Bu kart zaten eşleşti.');
    assert.equal(mem.flip(99), 'Geçersiz kart.');
  });
});
