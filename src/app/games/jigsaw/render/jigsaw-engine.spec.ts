import { Container } from 'pixi.js';
import { createJigsawLayout, JigsawLayout } from '../core/jigsaw-layout';
import { JigsawEngine } from './jigsaw-engine';

/**
 * Drives the real engine with real DOM pointer events (WebGL via headless Chrome).
 * Internals are reached through `any` only to locate pieces on screen.
 */
describe('JigsawEngine (interaction)', () => {
  let host: HTMLDivElement;
  let engine: JigsawEngine;
  let layout: JigsawLayout;
  let connected = 0;
  let completed = false;
  let snaps: string[] = [];

  beforeEach(async () => {
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:800px';
    document.body.appendChild(host);
    layout = createJigsawLayout({ seed: 11, pieceCount: 12, aspect: 4 / 3 });
    const picture = document.createElement('canvas');
    picture.width = layout.width;
    picture.height = layout.height;
    connected = 0;
    completed = false;
    snaps = [];
    engine = new JigsawEngine(layout, picture, {
      onProgress: (c) => (connected = c),
      onComplete: () => (completed = true),
      onSnap: (kind) => snaps.push(kind),
    });
    await engine.init(host);
    engine.setInteractive(true);
  });

  afterEach(() => {
    engine.destroy();
    host.remove();
  });

  const internals = () => engine as unknown as { world: Container; pieces: any[]; bringToFront(g: unknown): void };

  function toScreen(x: number, y: number) {
    const p = internals().world.toGlobal({ x, y });
    const r = host.querySelector('canvas')!.getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }

  function drag(index: number, toX: number, toY: number) {
    const piece = internals().pieces[index];
    internals().bringToFront(piece.group);
    const cx = layout.pieceWidth / 2;
    const cy = layout.pieceHeight / 2;
    const from = toScreen(piece.x + cx, piece.y + cy);
    const to = toScreen(toX + cx, toY + cy);
    const canvas = host.querySelector('canvas')!;
    const fire = (type: string, p: { x: number; y: number }) =>
      canvas.dispatchEvent(
        new PointerEvent(type, { clientX: p.x, clientY: p.y, pointerId: 1, isPrimary: true, pointerType: 'mouse', bubbles: true, button: 0 }),
      );
    fire('pointerdown', from);
    fire('pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    fire('pointermove', to);
    fire('pointerup', to);
  }

  it('does not connect a piece dropped far from anything', () => {
    // Well outside the table, where no other piece can be.
    drag(5, layout.table.x - layout.width, layout.table.y - layout.height);
    expect(connected).toBe(0);
    expect(snaps).toEqual([]);
  });

  it('joins two neighbouring pieces off the board', () => {
    const p0 = internals().pieces[0];
    // Drop piece 1 roughly to the right of piece 0, wherever piece 0 lies.
    drag(1, p0.x + layout.pieceWidth + 6, p0.y - 4);
    expect(snaps).toEqual(['join']);
    expect(connected).toBe(1);
    expect(internals().pieces[1].group).toBe(p0.group);
    expect(p0.group.locked).toBeFalse();
  });

  it('solves the whole puzzle by dragging pieces near their slots', () => {
    for (const def of layout.pieces) {
      if (internals().pieces[def.index].group.locked) continue;
      drag(def.index, def.correctX + 5, def.correctY - 4);
    }
    expect(snaps.every((s) => s === 'board')).toBeTrue();
    expect(connected).toBe(layout.pieceCount - 1);
    expect(completed).toBeTrue();
  });
});
