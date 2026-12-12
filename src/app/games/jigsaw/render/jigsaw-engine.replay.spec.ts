import { Container } from 'pixi.js';
import { createJigsawLayout, JigsawLayout, neighbours } from '../core/jigsaw-layout';
import { decodeReplay, encodeReplay, JigsawAction, JigsawRecorder } from '../core/replay';
import { JigsawEngine, JigsawEngineEvents } from './jigsaw-engine';

/** Links, actions, replay determinism and the rotate variant (real WebGL in headless Chrome). */
describe('JigsawEngine (links, replay, rotation)', () => {
  const hosts: HTMLDivElement[] = [];
  const engines: JigsawEngine[] = [];

  afterEach(() => {
    engines.splice(0).forEach((e) => e.destroy());
    hosts.splice(0).forEach((h) => h.remove());
  });

  async function make(layout: JigsawLayout, events: JigsawEngineEvents = {}): Promise<JigsawEngine> {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:800px';
    document.body.appendChild(host);
    const picture = document.createElement('canvas');
    picture.width = layout.width;
    picture.height = layout.height;
    const engine = new JigsawEngine(layout, picture, events);
    await engine.init(host);
    engine.setInteractive(true);
    hosts.push(host);
    engines.push(engine);
    return engine;
  }

  const internals = (e: JigsawEngine) => e as unknown as { world: Container; pieces: any[]; bringToFront(g: unknown): void };

  function pointer(engine: JigsawEngine, type: string, p: { x: number; y: number }, button = 0) {
    const canvas = (engine as any).app.canvas as HTMLCanvasElement;
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: p.x,
        clientY: p.y,
        pointerId: 1,
        isPrimary: true,
        pointerType: 'mouse',
        bubbles: true,
        button,
        buttons: type === 'pointerup' ? 0 : button === 2 ? 2 : 1,
      }),
    );
  }

  function toScreen(engine: JigsawEngine, x: number, y: number) {
    const p = internals(engine).world.toGlobal({ x, y });
    const r = ((engine as any).app.canvas as HTMLCanvasElement).getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }

  function pieceCentre(engine: JigsawEngine, layout: JigsawLayout, index: number) {
    const piece = internals(engine).pieces[index];
    internals(engine).bringToFront(piece.group);
    return toScreen(engine, piece.x + layout.pieceWidth / 2, piece.y + layout.pieceHeight / 2);
  }

  function drag(engine: JigsawEngine, layout: JigsawLayout, index: number, toX: number, toY: number) {
    const from = pieceCentre(engine, layout, index);
    const to = toScreen(engine, toX + layout.pieceWidth / 2, toY + layout.pieceHeight / 2);
    pointer(engine, 'pointerdown', from);
    pointer(engine, 'pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    pointer(engine, 'pointermove', to);
    pointer(engine, 'pointerup', to);
  }

  /** Union-find over pieces + a board node (index pieceCount), like the server. */
  function checkLinks(layout: JigsawLayout, links: [number, number][]): number {
    const n = layout.pieceCount;
    const parent = Array.from({ length: n + 1 }, (_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (const [a, b] of links) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(n);
      if (b !== -1) expect(neighbours(layout, a)).toContain(b);
      const ra = find(a);
      const rb = find(b === -1 ? n : b);
      expect(ra).not.toBe(rb); // every link merges two different sets
      parent[ra] = rb;
    }
    return new Set(Array.from({ length: n }, (_, i) => find(i))).size;
  }

  it('emits links that connect every piece when solved on the board', async () => {
    const layout = createJigsawLayout({ seed: 21, pieceCount: 12, aspect: 4 / 3 });
    const links: [number, number][] = [];
    const order: string[] = [];
    let completed = false;
    const engine = await make(layout, {
      onLink: (a, b) => {
        links.push([a, b]);
        order.push('link');
      },
      onProgress: () => order.push('progress'),
      onComplete: () => (completed = true),
    });
    order.length = 0;
    for (const def of layout.pieces) engine.applyAction({ k: 'd', i: def.index, x: def.correctX + 3, y: def.correctY - 2 }, false);
    expect(completed).toBeTrue();
    expect(links.length).toBe(layout.pieceCount);
    expect(checkLinks(layout, links)).toBe(1);
    // A link always comes before the progress event of its drop.
    expect(order[0]).toBe('link');
  });

  it('emits links for an off-board assembly that glides onto the board', async () => {
    const layout = createJigsawLayout({ seed: 22, pieceCount: 12, aspect: 4 / 3 });
    const links: [number, number][] = [];
    let completed = false;
    const engine = await make(layout, { onLink: (a, b) => links.push([a, b]), onComplete: () => (completed = true) });
    const ox = layout.table.x - layout.width * 2;
    const oy = layout.table.y - layout.height * 2;
    for (const def of layout.pieces) engine.applyAction({ k: 'd', i: def.index, x: ox + def.correctX, y: oy + def.correctY }, false);
    expect(completed).toBeTrue();
    expect(links[links.length - 1][1]).toBe(-1);
    expect(checkLinks(layout, links)).toBe(1);
    expect(engine.getState().board.length).toBe(layout.pieceCount);
  });

  it('replays recorded live play to the identical final state', async () => {
    const layout = createJigsawLayout({ seed: 31, pieceCount: 20, aspect: 4 / 3 });
    const rec = new JigsawRecorder();
    const liveLinks: [number, number][] = [];
    const live = await make(layout, { onAction: (a) => rec.record(a), onLink: (a, b) => liveLinks.push([a, b]) });

    const P = internals(live).pieces;
    const d = (i: number, x: number, y: number) => {
      const before = rec.actions.length;
      drag(live, layout, i, x, y);
      expect(rec.actions.length).withContext('drag ' + i).toBe(before + 1);
    };
    // Some neighbour joins off the board (with fractional offsets), some board drops, helpers.
    d(1, P[0].x + layout.pieceWidth + 3.37, P[0].y - 2.71);
    d(6, P[5].x + layout.pieceWidth - 1.13, P[5].y + 4.06);
    d(3, layout.table.x + 5.5, layout.table.y + 5.5);
    live.gatherEdges();
    d(7, layout.pieces[7].correctX + 4.4, layout.pieces[7].correctY - 3.3);
    live.scramble(4, 12345);
    // Let the scramble's flight finish (a piece mid-air can't be picked where its data says).
    (live as unknown as { live: Set<{ progress(v: number): void }> }).live.forEach((t) => t.progress(1));
    d(8, layout.pieces[8].correctX - 2.2, layout.pieces[8].correctY + 1.9);
    d(12, P[11].x + layout.pieceWidth + 0.55, P[11].y + 0.45);
    expect(rec.actions.length).toBe(8);

    // Round-trip the recording through the compact encoding too.
    const replay = decodeReplay(encodeReplay(rec.build({ seed: 31, pieces: 20, picture: 'x', variant: 'classic' })))!;
    expect(replay).not.toBeNull();

    const replayLinks: [number, number][] = [];
    const actions: JigsawAction[] = [];
    const viewer = await make(createJigsawLayout({ seed: 31, pieceCount: 20, aspect: 4 / 3 }), {
      onLink: (a, b) => replayLinks.push([a, b]),
      onAction: (a) => actions.push(a),
    });
    for (const [, a] of replay.actions) viewer.applyAction(a, false);

    expect(liveLinks.length).toBeGreaterThan(0);
    expect(replayLinks).toEqual(liveLinks);
    expect(actions).toEqual([]); // applyAction never re-emits actions
    expect(viewer.getState()).toEqual(live.getState());
  });

  it('blocks joining while rotated and joins once turned upright', async () => {
    const layout = createJigsawLayout({ seed: 41, pieceCount: 12, aspect: 4 / 3, rotate: true });
    const links: [number, number][] = [];
    const engine = await make(layout, { onLink: (a, b) => links.push([a, b]) });
    const P = internals(engine).pieces;
    engine.applyAction({ k: 'r', i: 0, r: 0 }, false);
    engine.applyAction({ k: 'r', i: 1, r: 2 }, false);
    // Move piece 0 far away so nothing else is near.
    engine.applyAction({ k: 'd', i: 0, x: layout.table.x - layout.width, y: layout.table.y - layout.height }, false);
    links.length = 0;

    engine.applyAction({ k: 'd', i: 1, x: P[0].x + layout.pieceWidth + 2, y: P[0].y + 1 }, false);
    expect(links).toEqual([]);
    expect(P[1].group).not.toBe(P[0].group);

    // Rotated pieces can't lock onto the board either.
    engine.applyAction({ k: 'r', i: 5, r: 1 }, false);
    engine.applyAction({ k: 'd', i: 5, x: layout.pieces[5].correctX, y: layout.pieces[5].correctY }, false);
    expect(engine.getState().board).toEqual([]);

    engine.applyAction({ k: 'r', i: 1, r: 3 }, false);
    expect(links).toEqual([]);
    engine.applyAction({ k: 'r', i: 1, r: 0 }, false);
    expect(links).toEqual([[1, 0]]);
    expect(P[1].group).toBe(P[0].group);
    // Groups can't be rotated.
    engine.applyAction({ k: 'r', i: 1, r: 1 }, false);
    expect(P[1].r).toBe(0);
  });

  it('rotates with right click and double click, recording r actions', async () => {
    const layout = createJigsawLayout({ seed: 43, pieceCount: 12, aspect: 4 / 3, rotate: true });
    const acts: JigsawAction[] = [];
    const engine = await make(layout, { onAction: (a) => acts.push(a) });
    const P = internals(engine).pieces;
    // Park piece 4 upright in a visible table corner.
    engine.applyAction({ k: 'r', i: 4, r: 0 }, false);
    engine.applyAction({ k: 'd', i: 4, x: layout.table.x + 2, y: layout.table.y + 2 }, false);
    expect(P[4].group.pieces.length).toBe(1);

    const c = pieceCentre(engine, layout, 4);
    pointer(engine, 'pointerdown', c, 2);
    pointer(engine, 'pointerup', c, 2);
    expect(P[4].r).toBe(1);
    expect(acts).toEqual([{ k: 'r', i: 4, r: 1 }]);

    acts.length = 0;
    pointer(engine, 'pointerdown', c);
    pointer(engine, 'pointerup', c);
    pointer(engine, 'pointerdown', c);
    pointer(engine, 'pointerup', c);
    expect(P[4].r).toBe(2);
    expect(acts.map((a) => a.k)).toEqual(['d', 'r']);

    expect(engine.rotatePiece(4)).toBeTrue();
    expect(P[4].r).toBe(3);
    engine.setFrozen(true);
    expect(engine.rotatePiece(4)).toBeFalse();
    engine.setFrozen(false);
  });

  it('freezes picking and hides non-edge clusters in edges-only mode', async () => {
    const layout = createJigsawLayout({ seed: 51, pieceCount: 20, aspect: 4 / 3 });
    const acts: JigsawAction[] = [];
    const engine = await make(layout, { onAction: (a) => acts.push(a) });
    const inner = layout.pieces.find((p) => !p.isEdge)!;
    const pick = (i: number) => {
      const c = internals(engine).world.toLocal(pieceCentre(engine, layout, i));
      return (engine as any).pick(c.x, c.y);
    };
    expect(pick(inner.index)?.index).toBe(inner.index);
    engine.setEdgesOnly(true);
    expect(pick(inner.index)?.index).not.toBe(inner.index);
    engine.setEdgesOnly(false);

    engine.setFrozen(true);
    drag(engine, layout, inner.index, layout.table.x, layout.table.y);
    expect(acts).toEqual([]);
    engine.setFrozen(false);
    drag(engine, layout, inner.index, layout.table.x + 2, layout.table.y + 2);
    expect(acts.length).toBe(1);
  });

  it('scrambles deterministically and only loose single pieces', async () => {
    const layout = createJigsawLayout({ seed: 61, pieceCount: 20, aspect: 4 / 3 });
    const a = await make(layout);
    const b = await make(layout);
    a.applyAction({ k: 'd', i: 0, x: 0, y: 0 }, false); // locks piece 0
    b.applyAction({ k: 'd', i: 0, x: 0, y: 0 }, false);
    const acts: JigsawAction[] = [];
    (a as any).events.onAction = (x: JigsawAction) => acts.push(x);
    a.scramble(50, 999);
    b.applyAction({ k: 's', seed: 999, n: 50 }, false);
    expect(acts).toEqual([{ k: 's', seed: 999, n: 50 }]);
    expect(a.getState()).toEqual(b.getState());
    const s = a.getState();
    expect(s.positions[0]).toEqual([0, 0]);
    for (let i = 1; i < layout.pieceCount; i++) {
      const [x, y] = s.positions[i];
      const onBoard = x + layout.pieceWidth > 0 && x < layout.width && y + layout.pieceHeight > 0 && y < layout.height;
      expect(onBoard).toBeFalse();
    }
  });
});
