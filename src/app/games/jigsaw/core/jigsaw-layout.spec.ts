import { chooseGrid, createJigsawLayout, neighbours, pointInPolygon } from './jigsaw-layout';

describe('jigsaw layout', () => {
  it('picks grids close to the requested piece count', () => {
    for (const n of [24, 48, 100, 300, 500, 1000]) {
      const { cols, rows } = chooseGrid(n, 4 / 3);
      expect(Math.abs(cols * rows - n) / n).toBeLessThan(0.08);
    }
  });

  it('is deterministic for the same seed (fair multiplayer)', () => {
    const a = createJigsawLayout({ seed: 42, pieceCount: 100, aspect: 4 / 3 });
    const b = createJigsawLayout({ seed: 42, pieceCount: 100, aspect: 4 / 3 });
    expect(a.pieces.map((p) => [p.startX, p.startY, ...p.outline])).toEqual(
      b.pieces.map((p) => [p.startX, p.startY, ...p.outline]),
    );
  });

  it('gives different cuts for different seeds', () => {
    const a = createJigsawLayout({ seed: 1, pieceCount: 48, aspect: 4 / 3 });
    const b = createJigsawLayout({ seed: 2, pieceCount: 48, aspect: 4 / 3 });
    expect(a.pieces[10].outline).not.toEqual(b.pieces[10].outline);
  });

  it('keeps the 1000-piece atlas inside a 4096px texture', () => {
    const l = createJigsawLayout({ seed: 7, pieceCount: 1000, aspect: 4 / 3 });
    expect(l.cols * (l.pieceWidth + 2 * l.margin)).toBeLessThanOrEqual(4096);
    expect(l.rows * (l.pieceHeight + 2 * l.margin)).toBeLessThanOrEqual(4096);
  });

  it('never scatters a piece onto the board', () => {
    const l = createJigsawLayout({ seed: 3, pieceCount: 300, aspect: 4 / 3 });
    const onBoard = l.pieces.filter(
      (p) => p.startX + l.pieceWidth > 0 && p.startX < l.width && p.startY + l.pieceHeight > 0 && p.startY < l.height,
    );
    expect(onBoard.length).toBe(0);
  });

  it('makes neighbouring pieces interlock exactly (shared edge points)', () => {
    const l = createJigsawLayout({ seed: 9, pieceCount: 48, aspect: 4 / 3 });
    const toWorld = (i: number) => {
      const p = l.pieces[i];
      const pts = new Set<string>();
      for (let k = 0; k < p.outline.length; k += 2) {
        pts.add(`${(p.outline[k] + p.correctX).toFixed(3)},${(p.outline[k + 1] + p.correctY).toFixed(3)}`);
      }
      return pts;
    };
    const a = toWorld(0);
    const b = toWorld(1);
    const shared = [...a].filter((s) => b.has(s));
    expect(shared.length).toBeGreaterThan(20);
  });

  it('hit-tests inside the piece core and outside far away', () => {
    const l = createJigsawLayout({ seed: 5, pieceCount: 24, aspect: 4 / 3 });
    const p = l.pieces[7];
    expect(pointInPolygon(p.outline, l.pieceWidth / 2, l.pieceHeight / 2)).toBeTrue();
    expect(pointInPolygon(p.outline, -l.margin * 2, -l.margin * 2)).toBeFalse();
  });

  it('lists 4-connected neighbours', () => {
    const l = createJigsawLayout({ seed: 5, pieceCount: 24, aspect: 4 / 3 });
    expect(neighbours(l, 0).sort((x, y) => x - y)).toEqual([1, l.cols]);
  });
it('gives quarter-turn start rotations only in the rotate variant', () => {
    const classic = createJigsawLayout({ seed: 8, pieceCount: 48, aspect: 4 / 3 });
    expect(classic.rotate).toBeFalse();
    expect(classic.pieces.every((p) => p.startRotation === 0)).toBeTrue();
    const a = createJigsawLayout({ seed: 8, pieceCount: 48, aspect: 4 / 3, rotate: true });
    const b = createJigsawLayout({ seed: 8, pieceCount: 48, aspect: 4 / 3, rotate: true });
    expect(a.pieces.map((p) => p.startRotation)).toEqual(b.pieces.map((p) => p.startRotation));
    expect(a.pieces.some((p) => p.startRotation !== 0)).toBeTrue();
    // Cuts and scatter don't change with the variant.
    expect(a.pieces.map((p) => [p.startX, p.startY])).toEqual(classic.pieces.map((p) => [p.startX, p.startY]));
  });
});
