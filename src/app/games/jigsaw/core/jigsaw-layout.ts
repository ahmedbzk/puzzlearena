import { Rng, subSeed } from './rng';

/**
 * Pure, renderer-independent jigsaw geometry.
 *
 * Everything here is deterministic from (seed, pieceCount, aspect) so the
 * same code can later run on the server to validate moves and progress.
 * Coordinates are in "image space": the finished puzzle occupies
 * (0, 0) → (width, height).
 */

export interface JigsawLayoutOptions {
  seed: number;
  /** Requested number of pieces; the actual count is the nearest grid (cols × rows). */
  pieceCount: number;
  /** Image width / height. */
  aspect: number;
  /** Max texture size the renderer may use for the piece atlas. */
  maxAtlasSize?: number;
  /** Rotation variant: pieces start turned by random quarter turns. */
  rotate?: boolean;
}

export interface PieceDef {
  index: number;
  col: number;
  row: number;
  /** Solved position of the piece's core rectangle (top-left), image space. */
  correctX: number;
  correctY: number;
  /** Outline polygon relative to the core top-left, flat [x0, y0, x1, y1, ...]. */
  outline: number[];
  isEdge: boolean;
  /** Initial scattered position (top-left of the core rectangle). */
  startX: number;
  startY: number;
  /** Initial rotation in quarter turns (always 0 unless the layout is a rotate variant). */
  startRotation: 0 | 1 | 2 | 3;
}

export interface JigsawLayout {
  seed: number;
  cols: number;
  rows: number;
  pieceCount: number;
  /** Core size of one piece (without tabs). */
  pieceWidth: number;
  pieceHeight: number;
  /** Extra room around the core that tabs may occupy. */
  margin: number;
  width: number;
  height: number;
  pieces: PieceDef[];
  /** Rotation variant. */
  rotate: boolean;
  /** Area that contains every scattered piece (used to fit the camera). */
  table: { x: number; y: number; width: number; height: number };
}

type Pt = { x: number; y: number };

interface EdgeShape {
  flip: 1 | -1;
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
}

const TAB = 0.1; // tab size relative to edge length
const JITTER = 0.04; // shape randomness
const SAMPLES_PER_CURVE = 14;

export function chooseGrid(pieceCount: number, aspect: number): { cols: number; rows: number } {
  let best = { cols: 2, rows: 2, score: Infinity };
  for (let cols = 2; cols <= 80; cols++) {
    for (let rows = 2; rows <= 80; rows++) {
      const count = cols * rows;
      // Prefer counts close to the requested one and pieces close to square.
      const pieceAspect = aspect / (cols / rows);
      const score = Math.abs(count - pieceCount) / pieceCount + Math.abs(Math.log(pieceAspect)) * 0.6;
      if (score < best.score) best = { cols, rows, score };
    }
  }
  return { cols: best.cols, rows: best.rows };
}

export function createJigsawLayout(opts: JigsawLayoutOptions): JigsawLayout {
  const maxAtlas = opts.maxAtlasSize ?? 4096;
  const { cols, rows } = chooseGrid(opts.pieceCount, opts.aspect);

  // Bigger puzzles get a bigger picture so pieces stay readable when zoomed in.
  let width = cols <= 12 ? 1600 : Math.min(2600, Math.max(1600, cols * 66));
  let pieceWidth = Math.floor(width / cols);
  let pieceHeight = Math.floor(width / opts.aspect / rows);
  let margin = Math.ceil(Math.max(pieceWidth, pieceHeight) * 0.32);

  // Keep the piece atlas within the GPU texture limit.
  while (cols * (pieceWidth + 2 * margin) > maxAtlas || rows * (pieceHeight + 2 * margin) > maxAtlas) {
    pieceWidth = Math.floor(pieceWidth * 0.95);
    pieceHeight = Math.floor(pieceHeight * 0.95);
    margin = Math.ceil(Math.max(pieceWidth, pieceHeight) * 0.32);
  }
  width = pieceWidth * cols;
  const height = pieceHeight * rows;

  const shapeRng = new Rng(subSeed(opts.seed, 1));
  const shape = (): EdgeShape => ({
    flip: shapeRng.sign(),
    a: shapeRng.range(-JITTER, JITTER),
    b: shapeRng.range(-JITTER, JITTER),
    c: shapeRng.range(-JITTER, JITTER),
    d: shapeRng.range(-JITTER, JITTER),
    e: shapeRng.range(-JITTER, JITTER),
  });

  // Horizontal edges: hEdges[r][c] is the line y = r * ph, from x = c*pw to (c+1)*pw (left → right).
  const hEdges: Pt[][][] = [];
  for (let r = 0; r <= rows; r++) {
    hEdges[r] = [];
    for (let c = 0; c < cols; c++) {
      const p0 = { x: c * pieceWidth, y: r * pieceHeight };
      const p1 = { x: (c + 1) * pieceWidth, y: r * pieceHeight };
      hEdges[r][c] = edgePoints(p0, p1, r === 0 || r === rows ? null : shape());
    }
  }
  // Vertical edges: vEdges[r][c] is the line x = c * pw, from y = r*ph to (r+1)*ph (top → bottom).
  const vEdges: Pt[][][] = [];
  for (let r = 0; r < rows; r++) {
    vEdges[r] = [];
    for (let c = 0; c <= cols; c++) {
      const p0 = { x: c * pieceWidth, y: r * pieceHeight };
      const p1 = { x: c * pieceWidth, y: (r + 1) * pieceHeight };
      vEdges[r][c] = edgePoints(p0, p1, c === 0 || c === cols ? null : shape());
    }
  }

  // Board on the left, loose pieces in an area on its right (landscape screens, phones too):
  // nothing is scattered above or below the board, where it ended up off-screen.
  const pad = Math.max(pieceWidth, pieceHeight) * 0.5;
  const table = {
    x: -pad,
    y: -pad,
    width: width * 2.7 + pad * 2,
    height: height + pad * 2,
  };

  const scatterRng = new Rng(subSeed(opts.seed, 2));
  const rotRng = new Rng(subSeed(opts.seed, 3));
  const rotate = !!opts.rotate;
  const pieces: PieceDef[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * pieceWidth;
      const oy = r * pieceHeight;
      // Clockwise outline: top, right, bottom (reversed), left (reversed).
      const loop: Pt[] = [
        ...hEdges[r][c].slice(0, -1),
        ...vEdges[r][c + 1].slice(0, -1),
        ...[...hEdges[r + 1][c]].reverse().slice(0, -1),
        ...[...vEdges[r][c]].reverse().slice(0, -1),
      ];
      const outline: number[] = [];
      for (const p of loop) outline.push(p.x - ox, p.y - oy);

      // Scatter around the board, never on top of it.
      const { x: sx, y: sy } = randomTablePosition({ table, width, height, pieceWidth, pieceHeight }, scatterRng);
      const startRotation = (rotate ? rotRng.int(0, 3) : 0) as 0 | 1 | 2 | 3;

      pieces.push({
        index: r * cols + c,
        col: c,
        row: r,
        correctX: ox,
        correctY: oy,
        outline,
        isEdge: r === 0 || c === 0 || r === rows - 1 || c === cols - 1,
        startX: sx,
        startY: sy,
        startRotation,
      });
    }
  }

  return {
    seed: opts.seed,
    cols,
    rows,
    pieceCount: cols * rows,
    pieceWidth,
    pieceHeight,
    margin,
    width,
    height,
    pieces,
    rotate,
    table,
  };
}

/** Random table position (core top-left) that keeps clear of the board. */
export function randomTablePosition(
  l: Pick<JigsawLayout, 'table' | 'width' | 'height' | 'pieceWidth' | 'pieceHeight'>,
  rng: Rng,
): { x: number; y: number } {
  const { table, width, height, pieceWidth, pieceHeight } = l;
  const gap = Math.max(pieceWidth, pieceHeight) * 0.5;
  let x = 0;
  let y = 0;
  for (let attempt = 0; attempt < 200; attempt++) {
    x = rng.range(table.x, table.x + table.width - pieceWidth);
    y = rng.range(table.y, table.y + table.height - pieceHeight);
    const overlapsBoard = x + pieceWidth > -gap && x < width + gap && y + pieceHeight > -gap && y < height + gap;
    if (!overlapsBoard) break;
  }
  return { x, y };
}

/** Indices of the 4-connected neighbours of a piece. */
export function neighbours(layout: JigsawLayout, index: number): number[] {
  const c = index % layout.cols;
  const r = Math.floor(index / layout.cols);
  const out: number[] = [];
  if (c > 0) out.push(index - 1);
  if (c < layout.cols - 1) out.push(index + 1);
  if (r > 0) out.push(index - layout.cols);
  if (r < layout.rows - 1) out.push(index + layout.cols);
  return out;
}

export function pointInPolygon(poly: number[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Classic jigsaw tab built from three cubic Béziers (after Draradech's generator). */
function edgePoints(p0: Pt, p1: Pt, s: EdgeShape | null): Pt[] {
  if (!s) return [p0, p1];
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy * s.flip;
  const ny = ux * s.flip;
  const t = TAB;
  const map = (along: number, perp: number): Pt => ({
    x: p0.x + ux * along * len + nx * perp * len,
    y: p0.y + uy * along * len + ny * perp * len,
  });

  const cp = [
    map(0, 0),
    map(0.2, s.a),
    map(0.5 + s.b + s.d, -t + s.c),
    map(0.5 - t + s.b, t + s.c),
    map(0.5 - 2 * t + s.b - s.d, 3 * t + s.c),
    map(0.5 + 2 * t + s.b - s.d, 3 * t + s.c),
    map(0.5 + t + s.b, t + s.c),
    map(0.5 + s.b + s.d, -t + s.c),
    map(0.8, s.e),
    map(1, 0),
  ];
  // Snap the endpoints exactly so neighbouring pieces share identical corners.
  cp[0] = { ...p0 };
  cp[9] = { ...p1 };

  const pts: Pt[] = [cp[0]];
  for (let seg = 0; seg < 3; seg++) {
    const [a, b, c, d] = [cp[seg * 3], cp[seg * 3 + 1], cp[seg * 3 + 2], cp[seg * 3 + 3]];
    for (let i = 1; i <= SAMPLES_PER_CURVE; i++) {
      const u = i / SAMPLES_PER_CURVE;
      const v = 1 - u;
      pts.push({
        x: v * v * v * a.x + 3 * v * v * u * b.x + 3 * v * u * u * c.x + u * u * u * d.x,
        y: v * v * v * a.y + 3 * v * v * u * b.y + 3 * v * u * u * c.y + u * u * u * d.y,
      });
    }
  }
  pts[pts.length - 1] = { ...p1 };
  return pts;
}
