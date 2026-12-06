import { ArtThemeId, createArtCanvas } from '../../core/art/procedural-art';
import { JigsawLayout, createJigsawLayout } from '../../games/jigsaw/core/jigsaw-layout';
import { JigsawAction, parseActionItem } from '../../games/jigsaw/core/replay';
import { Rng } from '../../games/jigsaw/core/rng';
import { JigsawEngine } from '../../games/jigsaw/render/jigsaw-engine';
import { localized } from '../../core/i18n/i18n.service';

/** The puzzle a watched player is on (server RoundSpec). */
export interface SpecPuzzle {
  seed: number;
  mode: number;
  picture: string;
  variant: 'classic' | 'rotate';
  /** Picture shape (custom uploads); 4:3 otherwise. */
  aspect?: number;
  /** Draws the picture (custom uploads); the built-in art otherwise. */
  draw?: (width: number, height: number) => HTMLCanvasElement;
}

/**
 * Read-only view of another player's board.
 *
 * A real player's board is rebuilt from their moves, which the server relays live
 * (the same actions a replay uses). Bots have no board on the server, only progress,
 * so their board is acted out: pieces land in their solved spots as progress grows.
 */
export class Spectator {
  private engine?: JigsawEngine;
  private layout?: JigsawLayout;
  private ready = false;
  private pending: JigsawAction[] = [];
  private token = 0;
  private destroyed = false;
  /** Bots: piece order and how many are already placed. */
  private botOrder: number[] = [];
  private botPlaced = 0;
  private botProgress = 0;
  /** How this bot works through the puzzle (shown in the spectate header). */
  style: BotStyle = BOT_STYLES[0];

  constructor(
    private host: HTMLElement,
    readonly isBot: boolean,
    /** Room the screen around the board needs (HUD). */
    private safe = { top: 12, right: 12, bottom: 12, left: 12 },
  ) {}

  /** Builds the puzzle and replays every move made so far (without animation). */
  /**
   * @param botKey bots only: who this is (id + name). Picks the bot's own way of
   *   solving and its own scatter, so two bots never look alike.
   */
  async load(spec: SpecPuzzle, items: unknown[], progress = 0, botKey = ''): Promise<void> {
    const token = ++this.token;
    this.engine?.destroy();
    this.engine = undefined;
    this.ready = false;
    this.pending = [];
    this.botPlaced = 0;
    this.botProgress = progress;
    this.host.innerHTML = '';

    const layout = createJigsawLayout({ seed: spec.seed, pieceCount: spec.mode, aspect: spec.aspect ?? 4 / 3, rotate: spec.variant === 'rotate' });
    const canvas = spec.draw?.(layout.width, layout.height) ?? createArtCanvas(layout.width, layout.height, spec.picture as ArtThemeId, spec.seed);
    const engine = new JigsawEngine(layout, canvas, {});
    engine.setSafeArea(this.safe);
    await engine.init(this.host);
    if (this.destroyed || token !== this.token) {
      engine.destroy();
      return;
    }
    this.engine = engine;
    this.layout = layout;

    for (const item of items) {
      const a = parseActionItem(item);
      if (a) engine.applyAction(a, false);
    }
    for (const a of this.pending) engine.applyAction(a, false);
    this.pending = [];
    this.ready = true;

    if (this.isBot) {
      const rng = new Rng((hashKey(botKey) ^ spec.seed ^ 0x2545f491) >>> 0);
      this.style = BOT_STYLES[hashKey(botKey) % BOT_STYLES.length];
      shuffleScatter(engine, layout, rng);
      this.botOrder = botOrder(layout, rng, this.style);
      this.placeBot(false);
    }
  }

  /** New live moves of a real player. */
  push(items: unknown[]): void {
    for (const item of items) {
      const a = parseActionItem(item);
      if (!a) continue;
      if (this.ready) this.engine?.applyAction(a, true);
      else this.pending.push(a);
    }
  }

  /** A bot's progress changed (0..1). */
  setBotProgress(progress: number): void {
    this.botProgress = progress;
    if (this.ready) this.placeBot(true);
  }

  destroy(): void {
    this.destroyed = true;
    this.engine?.destroy();
    this.engine = undefined;
    this.host.innerHTML = '';
  }

  /**
   * k pieces on the board are k - 1 steps (the board itself joins them), so a bot
   * with s steps shows s + 1 pieces in place.
   */
  private placeBot(animate: boolean): void {
    const engine = this.engine;
    const layout = this.layout;
    if (!engine || !layout) return;
    const total = layout.pieceCount - 1;
    const steps = Math.round(Math.min(1, Math.max(0, this.botProgress)) * total);
    const target = steps === 0 ? 0 : Math.min(layout.pieceCount, steps + 1);
    while (this.botPlaced < target) {
      const def = layout.pieces[this.botOrder[this.botPlaced++]];
      if (layout.rotate) engine.applyAction({ k: 'r', i: def.index, r: 0 }, false);
      engine.applyAction({ k: 'd', i: def.index, x: def.correctX, y: def.correctY }, animate);
    }
  }
}

export interface BotStyle {
  id: 'frame-rows' | 'frame-cols' | 'center-out' | 'rings' | 'patches' | 'bottom-up' | 'diagonal';
  /** Short description for the spectate header. */
  label: string;
}
export const BOT_STYLES: BotStyle[] = [
  { id: 'frame-rows', label: 'Önce çerçeve, sonra satır satır' },
  { id: 'frame-cols', label: 'Önce çerçeve, sonra sütun sütun' },
  { id: 'center-out', label: 'Ortadan dışarı doğru' },
  { id: 'rings', label: 'Dıştan içe halka halka' },
  { id: 'patches', label: 'Adacıklar kurup birleştiriyor' },
  { id: 'bottom-up', label: 'Çerçeve, sonra aşağıdan yukarı' },
  { id: 'diagonal', label: 'Köşeden çapraz ilerliyor' },
];
for (const s of BOT_STYLES) localized(s, { label: `arena.botStyle.${s.id}` });

/** Stable number for a string (FNV-1a). */
function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Bots start from their own scatter: pieces swap their starting spots around. */
function shuffleScatter(engine: JigsawEngine, layout: JigsawLayout, rng: Rng): void {
  const spots = layout.pieces.map((p) => ({ x: p.startX, y: p.startY }));
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  layout.pieces.forEach((p, i) => {
    const spot = spots[i];
    const jitter = layout.pieceWidth * 0.35;
    engine.applyAction({ k: 'd', i: p.index, x: spot.x + rng.range(-jitter, jitter), y: spot.y + rng.range(-jitter, jitter) }, false);
  });
}

/** The order a bot places pieces in, by its style, with a little wandering so it looks human. */
function botOrder(layout: JigsawLayout, rng: Rng, style: BotStyle): number[] {
  const { cols, rows } = layout;
  const pieces = layout.pieces;
  const noisy = (list: { i: number; key: number }[], amount: number) =>
    list.map((x) => ({ i: x.i, key: x.key + rng.range(-amount, amount) })).sort((a, b) => a.key - b.key).map((x) => x.i);
  const edgesFirst = (inner: (p: (typeof pieces)[number]) => number, amount: number) => {
    const edges = noisy(pieces.filter((p) => p.isEdge).map((p) => ({ i: p.index, key: rng.next() })), 0.3);
    const rest = noisy(pieces.filter((p) => !p.isEdge).map((p) => ({ i: p.index, key: inner(p) })), amount);
    return [...edges, ...rest];
  };
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  switch (style.id) {
    case 'frame-rows':
      return edgesFirst((p) => p.row * cols + p.col, cols * 0.8);
    case 'frame-cols':
      return edgesFirst((p) => p.col * rows + p.row, rows * 0.8);
    case 'bottom-up':
      return edgesFirst((p) => (rows - 1 - p.row) * cols + p.col, cols * 0.8);
    case 'center-out':
      return noisy(pieces.map((p) => ({ i: p.index, key: Math.hypot(p.col - cx, (p.row - cy) * (cols / rows)) })), 1.2);
    case 'rings':
      return noisy(pieces.map((p) => ({ i: p.index, key: Math.min(p.col, p.row, cols - 1 - p.col, rows - 1 - p.row) * 100 + rng.next() * 100 })), 30);
    case 'diagonal': {
      const corner = rng.int(0, 3);
      return noisy(
        pieces.map((p) => {
          const c = corner & 1 ? cols - 1 - p.col : p.col;
          const r = corner & 2 ? rows - 1 - p.row : p.row;
          return { i: p.index, key: c + r };
        }),
        1.5,
      );
    }
    case 'patches': {
      // Grow a few islands from random starting pieces, one neighbour at a time.
      const seen = new Set<number>();
      const order: number[] = [];
      const at = (c: number, r: number) => r * cols + c;
      const byCell = new Map(pieces.map((p) => [at(p.col, p.row), p.index]));
      const frontier: number[] = [];
      const seeds = Math.max(2, Math.round(pieces.length / 30));
      for (let k = 0; k < seeds; k++) frontier.push(at(rng.int(0, cols - 1), rng.int(0, rows - 1)));
      while (order.length < pieces.length) {
        if (!frontier.length) {
          const left = pieces.find((p) => !seen.has(at(p.col, p.row)));
          if (!left) break;
          frontier.push(at(left.col, left.row));
        }
        const cell = frontier.splice(Math.floor(rng.next() * frontier.length), 1)[0];
        if (seen.has(cell)) continue;
        seen.add(cell);
        order.push(byCell.get(cell)!);
        const c = cell % cols;
        const r = Math.floor(cell / cols);
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc >= 0 && nr >= 0 && nc < cols && nr < rows && !seen.has(at(nc, nr))) frontier.push(at(nc, nr));
        }
      }
      return order;
    }
  }
}
