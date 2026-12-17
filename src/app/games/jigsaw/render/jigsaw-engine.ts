import { Application, CanvasSource, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
// Pixi's shaders without eval/new Function: the site's Content-Security-Policy forbids them.
import 'pixi.js/unsafe-eval';
import gsap from 'gsap';
import { JigsawLayout, neighbours, pointInPolygon, randomTablePosition } from '../core/jigsaw-layout';
import { JigsawAction } from '../core/replay';
import { Rng } from '../core/rng';

/**
 * PixiJS renderer + interaction for one jigsaw board.
 *
 * Framework-agnostic: the Angular component only creates it, feeds it a
 * picture and listens to callbacks. Must be created outside Angular's zone
 * so the 60 fps render loop doesn't trigger change detection.
 */

export interface JigsawEngineEvents {
  /** connected = pieceCount - number of separate clusters (0 … pieceCount-1). */
  onProgress?: (connected: number, total: number) => void;
  onSnap?: (kind: 'join' | 'board') => void;
  onPickUp?: () => void;
  onComplete?: () => void;
  /**
   * One per cluster merge, before onProgress: (a, b) grid neighbours joined, or
   * (a, -1) the cluster containing a merged into the board (also onto an empty board).
   */
  onLink?: (a: number, b: number) => void;
  /** Every state-changing action from user input or gatherEdges()/scramble()/rotatePiece(). */
  onAction?: (a: JigsawAction) => void;
}

type Rot = 0 | 1 | 2 | 3;
const QUARTER = Math.PI / 2;
const COS = [1, 0, -1, 0];
const SIN = [0, 1, 0, -1];
const ICE_TINT = 0xbfe2ff;
const HIDDEN_ALPHA = 0.12;
const DOUBLE_TAP_MS = 300;

interface Piece {
  index: number;
  x: number;
  y: number;
  correctX: number;
  correctY: number;
  outline: number[];
  /** Outer view: position = core top-left. */
  view: Container;
  /** Holds shadow + sprite, pivoted at the core centre for rotation. */
  inner: Container;
  shadow: Sprite;
  sprite: Sprite;
  group: Group;
  r: Rot;
  alphaTarget: number;
}

interface Group {
  pieces: Piece[];
  locked: boolean;
}

export class JigsawEngine {
  private app = new Application();
  private world = new Container();
  private boardLayer = new Container();
  private lockedLayer = new Container();
  private looseLayer = new Container();
  private fxLayer = new Container();
  private ghost?: Sprite;

  private pieces: Piece[] = [];
  private viewIndex = new Map<Container, Piece>();
  private groups = new Set<Group>();
  private boardGroup: Group = { pieces: [], locked: true };
  private atlas?: Texture;
  private sparkTexture?: Texture;

  private dragging: {
    group: Group;
    /** The grabbed piece; its rounded position is what the drop action records. */
    anchor: Piece;
    starts: { piece: Piece; x: number; y: number }[];
    offsets: { piece: Piece; dx: number; dy: number }[];
  } | null = null;
  private lastTap: { piece: Piece; time: number; x: number; y: number; moved: boolean } | null = null;
  /**
   * Tap to place (easier than dragging on a phone): a tap on a piece selects it, then a tap on
   * its cell on the board puts it there. A tap on a wrong cell shakes it; a tap on the table
   * outside the board moves it there.
   */
  private selected: Piece | null = null;
  private selectFx: Graphics[] = [];
  /** Was the tapped piece already selected when the finger went down (a second tap deselects). */
  private tapWasSelected = false;
  /** A press on empty space while a piece is selected; null once it turns into a pan. */
  private emptyTap: { x: number; y: number } | null = null;
  /** The piece picked up last: the Rotate button turns it (the pointer is on the button by then). */
  private lastHeld: Piece | null = null;
  private lastPointer: { x: number; y: number } | null = null;
  private frozen = false;
  private edgesOnly = false;
  /** Set while applyAction(.., false) runs: tweens jump to their end. */
  private instant = false;
  /** The pointer currently dragging or panning; others are ignored until it lifts. */
  private activePointer: number | null = null;
  private panning: { startX: number; startY: number; worldX: number; worldY: number } | null = null;
  private interactive = false;
  /** Screen lock (player's toggle): the table doesn't pan or wheel-zoom, pieces still move. */
  private viewLocked = false;
  private completed = false;
  private destroyed = false;
  private snapDist = 20;
  private shadowRest = 3;
  private shadowLift = 9;
  private host?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  /** Tweens/delayed calls still running; finished ones drop out so big matches don't pile them up. */
  private live = new Set<gsap.core.Animation>();
  /** Wall-clock timers (the opening hold): cleared on destroy and when the table is shown at once. */
  private timers: ReturnType<typeof setTimeout>[] = [];
  /** Resolves a running opening show early (late join: the table is shown at once). */
  private introDone: (() => void) | null = null;

  constructor(
    private layout: JigsawLayout,
    private picture: HTMLCanvasElement,
    private events: JigsawEngineEvents = {},
  ) {}

  async init(host: HTMLElement): Promise<void> {
    this.host = host;
    await this.app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: 'webgl',
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    host.appendChild(this.app.canvas);
    this.app.canvas.style.display = 'block';
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.app.canvas.addEventListener('wheel', this.onWheel, { passive: false });

    const { pieceWidth, pieceHeight } = this.layout;
    const size = Math.max(pieceWidth, pieceHeight);
    this.snapDist = size * 0.22;
    this.shadowRest = Math.max(2, size * 0.035);
    this.shadowLift = Math.max(6, size * 0.11);

    this.app.stage.addChild(this.world);
    this.world.addChild(this.boardLayer, this.lockedLayer, this.looseLayer, this.fxLayer);

    this.buildBoard();
    this.buildPieces();
    this.sparkTexture = this.makeSparkTexture();

    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on('pointerdown', this.onPointerDown);
    this.app.stage.on('globalpointermove', this.onPointerMove);
    this.app.stage.on('pointerup', this.onPointerUp);
    this.app.stage.on('pointerupoutside', this.onPointerUp);
    this.app.stage.on('pointercancel', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => {
      this.app.stage.hitArea = this.app.screen;
    });
    this.resizeObserver.observe(host);

    this.fitView(false);
    this.emitProgress();
  }

  setInteractive(value: boolean): void {
    this.interactive = value;
    if (!value) this.select(null);
  }

  /**
   * Locks the camera, so a touch that misses a piece doesn't drag the table away.
   * The zoom / "show all" buttons still work.
   */
  setViewLocked(on: boolean): void {
    this.viewLocked = on;
    if (on) this.panning = null;
  }

  /** Blocks picking up/rotating (drops any current drag first) and tints loose pieces icy. */
  setFrozen(on: boolean): void {
    if (on) {
      this.endDrag();
      this.select(null);
    }
    this.frozen = on;
    this.refreshLooks();
  }

  /** Fades loose clusters without an edge piece and makes them unpickable. */
  setEdgesOnly(on: boolean): void {
    this.edgesOnly = on;
    if (this.selected && this.isHidden(this.selected.group)) this.select(null);
    this.refreshLooks();
  }

  /** Rotate a loose single piece by +90 deg (rotate variant only). Returns false if not allowed. */
  rotatePiece(index: number): boolean {
    const p = this.pieces[index];
    if (!p || !this.canUserRotate()) return false;
    this.endDrag();
    if (!this.canRotate(p)) return false;
    this.rotateLive(p);
    return true;
  }

  /**
   * Keyboard / Rotate button: rotates the dragged single piece (and keeps dragging it),
   * otherwise the piece under the last known pointer position, otherwise the piece picked up last.
   */
  rotateAtPointer(): boolean {
    if (!this.canUserRotate()) return false;
    if (this.dragging) {
      const p = this.dragging.anchor;
      if (this.dragging.group.pieces.length !== 1) return false;
      this.endDrag();
      if (!this.canRotate(p)) return false;
      this.rotateLive(p);
      if (!p.group.locked && this.lastPointer) this.startDrag(p, this.world.toLocal(this.lastPointer));
      return true;
    }
    let p: Piece | null = null;
    if (this.lastPointer) {
      const w = this.world.toLocal(this.lastPointer);
      p = this.pick(w.x, w.y);
    }
    if (!p || !this.canRotate(p)) p = this.lastHeld;
    if (!p || !this.canRotate(p)) return false;
    this.rotateLive(p);
    return true;
  }

  /**
   * Opening show before the countdown: the picture appears solved, then every piece flies
   * to its starting spot on the table. Resolves when the pieces have landed.
   */
  playIntro(seconds = 2.6, hold = 1): Promise<void> {
    return new Promise((resolve) => {
      if (this.destroyed || !this.pieces.length) return resolve();
      const fly = 1.1;
      const spread = Math.max(0.2, seconds - hold - fly);
      this.showAssembled();
      // The hold runs on the wall clock: GSAP's clock jumps ahead on its first tick after being idle
      // (first match after a page load), which made the picture leave ~0.45 s early.
      const t0 = performance.now();
      const holdTimer = setTimeout(() => {
        if (this.destroyed) return resolve();
        // Random take-off order, so the picture bursts apart instead of peeling row by row.
        const order = this.pieces.map((p) => p).sort(() => Math.random() - 0.5);
        order.forEach((p, i) => {
          const delay = (i / Math.max(1, order.length - 1)) * spread;
          this.tween(p.view, { x: p.x, y: p.y, duration: fly, delay, ease: 'power3.out' });
          this.tween(p.inner, { rotation: p.r * QUARTER, duration: fly, delay, ease: 'power2.out' });
          this.tween(p.shadow, { alpha: 0.45, duration: 0.3, delay: delay + fly * 0.5 });
        });
        setTimeout(resolve, Math.max(0, seconds * 1000 - (performance.now() - t0)));
      }, hold * 1000);
      this.timers.push(holdTimer);
      this.introDone = resolve;
    });
  }

  /**
   * Draws every piece on its place in the picture (no shadow, no turn), without moving the
   * real game state: call it right after init(), so the scattered table is never seen before
   * the opening show.
   */
  showAssembled(): void {
    for (const p of this.pieces) {
      gsap.killTweensOf(p.view);
      gsap.killTweensOf(p.inner);
      gsap.killTweensOf(p.shadow);
      p.view.position.set(p.correctX, p.correctY);
      p.inner.rotation = 0;
      p.shadow.alpha = 0;
    }
  }

  /** Puts every piece straight back on its table spot (after showAssembled(), when there is no time for the show). */
  showTable(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.introDone?.();
    this.introDone = null;
    for (const p of this.pieces) {
      gsap.killTweensOf(p.view);
      gsap.killTweensOf(p.inner);
      gsap.killTweensOf(p.shadow);
      p.view.position.set(p.x, p.y);
      p.inner.rotation = p.r * QUARTER;
      p.shadow.alpha = 0.45;
    }
  }

  private hintFx: Graphics[] = [];

  /**
   * Idle help: a yellow frame where one loose piece belongs, and the same frame on the piece.
   * Prefers a piece that fits next to what is already on the board, then edge pieces.
   */
  showHint(): boolean {
    this.clearHint();
    if (this.destroyed || this.completed) return false;
    const loose = this.pieces.filter((p) => !p.group.locked && !this.isHidden(p.group));
    if (!loose.length) return false;
    const onBoard = new Set(this.boardGroup.pieces.map((p) => p.index));
    const byBoard = loose.filter((p) => neighbours(this.layout, p.index).some((n) => onBoard.has(n)));
    const edges = loose.filter((p) => this.isEdgePiece(p.index));
    const pool = byBoard.length ? byBoard : edges.length ? edges : loose;
    const p = pool[Math.floor(Math.random() * pool.length)];
    const width = Math.max(3, Math.max(this.layout.pieceWidth, this.layout.pieceHeight) * 0.06);
    const target = new Graphics()
      .poly(p.outline.map((v, i) => v + (i % 2 === 0 ? p.correctX : p.correctY)))
      .fill({ color: 0xfacc15, alpha: 0.18 })
      .stroke({ color: 0xfacc15, width, alpha: 1 });
    this.fxLayer.addChild(target);
    // On the piece itself (inside the rotating container, so it turns and moves with it).
    const mark = new Graphics().poly(p.outline).stroke({ color: 0xfacc15, width, alpha: 1 });
    p.inner.addChild(mark);
    this.bringToFront(p.group);
    for (const g of [target, mark]) gsap.to(g, { alpha: 0.35, duration: 0.6, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    this.hintFx = [target, mark];
    return true;
  }

  clearHint(): void {
    for (const g of this.hintFx) {
      gsap.killTweensOf(g);
      g.destroy();
    }
    this.hintFx = [];
  }

  /** Scramble attack: moves up to n loose single pieces (chosen from seed) to random table spots. */
  scramble(n: number, seed: number): void {
    this.endDrag();
    this.select(null);
    this.emitAction({ k: 's', seed, n });
    this.doScramble(n, seed);
  }

  /**
   * Reproduces a recorded action deterministically (replay viewer). Does not emit
   * onAction; onLink/onProgress/onComplete fire as usual.
   */
  applyAction(a: JigsawAction, animate = true): void {
    if (!this.pieces.length) return;
    this.instant = !animate;
    try {
      switch (a.k) {
        case 'd': {
          const p = this.pieces[a.i];
          if (p && Number.isFinite(a.x) && Number.isFinite(a.y)) this.dropAt(p, a.x, a.y);
          break;
        }
        case 'r': {
          const p = this.pieces[a.i];
          if (p && this.canRotate(p) && a.r >= 0 && a.r <= 3) this.setRotation(p, a.r);
          break;
        }
        case 'e':
          this.doGatherEdges();
          break;
        case 's':
          this.doScramble(a.n, a.seed);
          break;
      }
    } finally {
      this.instant = false;
    }
  }

  /** Cluster structure + piece data, for tests and replay checks. */
  getState(): { clusters: number[][]; board: number[]; rotations: number[]; positions: [number, number][] } {
    const sorted = (g: Group) => g.pieces.map((p) => p.index).sort((a, b) => a - b);
    const clusters = [...this.groups].map(sorted).sort((a, b) => a[0] - b[0]);
    return {
      clusters,
      board: sorted(this.boardGroup),
      rotations: this.pieces.map((p) => p.r),
      positions: this.pieces.map((p) => [p.x, p.y]),
    };
  }

  setGhostVisible(visible: boolean): void {
    if (this.ghost) this.tween(this.ghost, { alpha: visible ? 0.22 : 0, duration: 0.25 });
  }

  /** Screen space covered by HUD panels, so the camera fits the table into what's left. */
  private safeArea = { top: 0, right: 0, bottom: 0, left: 0 };

  setSafeArea(area: { top: number; right: number; bottom: number; left: number }): void {
    this.safeArea = area;
  }

  /** Zoom/pan so the whole table is visible. */
  fitView(animate = true): void {
    const { table } = this.layout;
    const a = this.safeArea;
    const sw = Math.max(100, this.app.screen.width - a.left - a.right);
    const sh = Math.max(100, this.app.screen.height - a.top - a.bottom);
    const scale = Math.min(sw / table.width, sh / table.height) * 0.97;
    const x = a.left + sw / 2 - (table.x + table.width / 2) * scale;
    const y = a.top + sh / 2 - (table.y + table.height / 2) * scale;
    if (animate) {
      this.tween(this.world, { x, y, duration: 0.45, ease: 'power2.out' });
      this.tween(this.world.scale, { x: scale, y: scale, duration: 0.45, ease: 'power2.out' });
    } else {
      this.world.position.set(x, y);
      this.world.scale.set(scale);
    }
  }

  zoomBy(factor: number): void {
    const sx = this.app.screen.width / 2;
    const sy = this.app.screen.height / 2;
    this.zoomAt(sx, sy, factor);
  }

  /** Collect loose single edge pieces to the area above the board — a classic helper. */
  gatherEdges(): void {
    this.endDrag();
    if (!this.pieces.some((p) => this.isLooseSingle(p) && this.isEdgePiece(p.index))) return;
    this.emitAction({ k: 'e' });
    this.doGatherEdges();
  }

  private doGatherEdges(): void {
    const loose = this.pieces.filter((p) => !p.group.locked && p.group.pieces.length === 1 && this.isEdgePiece(p.index));
    const { pieceWidth, pieceHeight, width, table } = this.layout;
    // Into the pieces area right of the board, in rows from its top-left corner.
    const left = width + Math.max(pieceWidth, pieceHeight) * 0.7;
    const room = Math.max(pieceWidth, table.x + table.width - left - pieceWidth);
    const perRow = Math.max(1, Math.floor(room / (pieceWidth * 1.35)) + 1);
    loose.forEach((p, i) => {
      const col = i % perRow;
      const row = Math.floor(i / perRow);
      p.x = left + col * pieceWidth * 1.35;
      p.y = table.y + row * pieceHeight * 1.35;
      this.bringToFront(p.group);
      this.tween(p.view, { x: p.x, y: p.y, duration: 0.5, delay: i * 0.004, ease: 'power3.out' });
    });
  }

  destroy(): void {
    this.destroyed = true;
    for (const g of this.hintFx) gsap.killTweensOf(g);
    this.resizeObserver?.disconnect();
    // Stop every tween/delayed call this engine started before its objects are destroyed.
    this.live.forEach((a) => a.kill());
    this.live.clear();
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.app.renderer) {
      this.app.canvas?.removeEventListener('wheel', this.onWheel);
      this.app.destroy(true, { children: true, texture: true, textureSource: true });
    }
  }

  // ------------------------------------------------------------ building

  private buildBoard(): void {
    const { width, height } = this.layout;
    const pad = Math.max(this.layout.pieceWidth, this.layout.pieceHeight) * 0.12;
    // The board is lighter than any table theme and framed in gold, so where the picture
    // goes is never lost against the table; faint cell lines show where each piece sits.
    const frame = new Graphics()
      .roundRect(-pad, -pad, width + pad * 2, height + pad * 2, pad)
      .fill({ color: 0x000000, alpha: 0.45 })
      .roundRect(-pad, -pad, width + pad * 2, height + pad * 2, pad)
      .stroke({ color: 0xffd23f, alpha: 0.9, width: Math.max(3, pad * 0.35) })
      .rect(0, 0, width, height)
      .fill({ color: 0x5b6aa3, alpha: 1 });
    const { cols, rows, pieceWidth: pw, pieceHeight: ph } = this.layout;
    for (let c = 1; c < cols; c++) frame.moveTo(c * pw, 0).lineTo(c * pw, height);
    for (let r = 1; r < rows; r++) frame.moveTo(0, r * ph).lineTo(width, r * ph);
    frame.stroke({ color: 0xffffff, alpha: 0.16, width: Math.max(1, pad * 0.12) });
    this.boardLayer.addChild(frame);

    this.ghost = new Sprite(Texture.from(this.picture));
    this.ghost.width = width;
    this.ghost.height = height;
    this.ghost.alpha = 0;
    this.boardLayer.addChild(this.ghost);
  }

  private buildPieces(): void {
    const { cols, rows, pieceWidth: pw, pieceHeight: ph, margin: m } = this.layout;
    const cellW = pw + 2 * m;
    const cellH = ph + 2 * m;
    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = cols * cellW;
    atlasCanvas.height = rows * cellH;
    const ctx = atlasCanvas.getContext('2d')!;
    const bevel = Math.max(1.5, Math.min(pw, ph) * 0.035);

    for (const def of this.layout.pieces) {
      const ax = def.col * cellW;
      const ay = def.row * cellH;
      const path = new Path2D();
      const o = def.outline;
      path.moveTo(o[0] + m, o[1] + m);
      for (let i = 2; i < o.length; i += 2) path.lineTo(o[i] + m, o[i + 1] + m);
      path.closePath();

      ctx.save();
      ctx.translate(ax, ay);
      ctx.clip(path);
      // Copy only the needed part of the picture.
      const sx = Math.max(0, def.correctX - m);
      const sy = Math.max(0, def.correctY - m);
      const sw = Math.min(this.picture.width, def.correctX + pw + m) - sx;
      const sh = Math.min(this.picture.height, def.correctY + ph + m) - sy;
      ctx.drawImage(this.picture, sx, sy, sw, sh, sx - def.correctX + m, sy - def.correctY + m, sw, sh);

      // Embossed bevel: light from top-left, shade at bottom-right.
      ctx.lineJoin = 'round';
      ctx.lineWidth = bevel * 2;
      ctx.save();
      ctx.translate(bevel * 0.9, bevel * 0.9);
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.stroke(path);
      ctx.restore();
      ctx.save();
      ctx.translate(-bevel * 0.9, -bevel * 0.9);
      ctx.strokeStyle = 'rgba(0,0,0,0.42)';
      ctx.stroke(path);
      ctx.restore();
      ctx.lineWidth = Math.max(1, bevel * 0.6);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.stroke(path);
      ctx.restore();
    }

    const source = new CanvasSource({ resource: atlasCanvas, autoGenerateMipmaps: true, scaleMode: 'linear' });
    this.atlas = new Texture({ source });

    for (const def of this.layout.pieces) {
      const tex = new Texture({
        source,
        frame: new Rectangle(def.col * cellW, def.row * cellH, cellW, cellH),
      });
      const view = new Container();
      const inner = new Container();
      inner.pivot.set(pw / 2, ph / 2);
      inner.position.set(pw / 2, ph / 2);
      const r = (def.startRotation ?? 0) as Rot;
      inner.rotation = r * QUARTER;
      const shadow = new Sprite(tex);
      shadow.tint = 0x000000;
      shadow.alpha = 0.45;
      const sprite = new Sprite(tex);
      sprite.position.set(-m, -m);
      inner.addChild(shadow, sprite);
      view.addChild(inner);
      view.position.set(def.startX, def.startY);
      this.looseLayer.addChild(view);

      const group: Group = { pieces: [], locked: false };
      const piece: Piece = {
        index: def.index,
        x: def.startX,
        y: def.startY,
        correctX: def.correctX,
        correctY: def.correctY,
        outline: def.outline,
        view,
        inner,
        shadow,
        sprite,
        group,
        r,
        alphaTarget: 1,
      };
      shadow.position.copyFrom(this.shadowPos(piece, this.shadowRest));
      group.pieces.push(piece);
      this.groups.add(group);
      this.pieces.push(piece);
      this.viewIndex.set(view, piece);
    }
  }

  private makeSparkTexture(): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,240,200,0.8)');
    g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return Texture.from(c);
  }

  // ------------------------------------------------------------ input

  private onPointerDown = (e: FederatedPointerEvent): void => {
    // One finger/mouse at a time: a second touch must not steal the group being dragged.
    // (The same pointer pressing again means its release was missed, so let it start over.)
    if (this.activePointer !== null && this.activePointer !== e.pointerId) return;
    const world = this.world.toLocal(e.global);
    this.lastPointer = { x: e.global.x, y: e.global.y };

    // Right click rotates a loose single piece (rotate variant).
    if (e.button === 2 && this.activePointer === null && this.canUserRotate()) {
      const target = this.pick(world.x, world.y);
      if (target && this.canRotate(target)) {
        this.rotateLive(target);
        return;
      }
    }

    this.activePointer = e.pointerId;
    const canGrab = e.button === 0 && this.interactive && !this.frozen;
    const piece = canGrab ? this.pick(world.x, world.y) : null;

    if (!piece) {
      this.emptyTap = this.selected && canGrab ? { x: e.global.x, y: e.global.y } : null;
      if (this.viewLocked) return;
      this.panning = { startX: e.global.x, startY: e.global.y, worldX: this.world.x, worldY: this.world.y };
      this.app.canvas.style.cursor = 'grabbing';
      return;
    }

    // Double tap/click on the same unmoved piece rotates it instead of dragging.
    const now = performance.now();
    const t = this.lastTap;
    if (
      t &&
      t.piece === piece &&
      now - t.time < DOUBLE_TAP_MS &&
      !t.moved &&
      Math.hypot(e.global.x - t.x, e.global.y - t.y) < 12 &&
      this.canUserRotate() &&
      this.canRotate(piece)
    ) {
      this.lastTap = null;
      this.rotateLive(piece);
      return;
    }
    this.lastTap = { piece, time: now, x: e.global.x, y: e.global.y, moved: false };
    this.tapWasSelected = !!this.selected && this.selected.group === piece.group;

    this.startDrag(piece, world);
    this.app.canvas.style.cursor = 'grabbing';
    this.events.onPickUp?.();
  };

  private startDrag(piece: Piece, world: { x: number; y: number }): void {
    const group = piece.group;
    this.lastHeld = piece;
    this.bringToFront(group);
    this.dragging = {
      group,
      anchor: piece,
      starts: group.pieces.map((p) => ({ piece: p, x: p.x, y: p.y })),
      offsets: group.pieces.map((p) => ({ piece: p, dx: p.x - world.x, dy: p.y - world.y })),
    };
    for (const p of group.pieces) {
      gsap.killTweensOf(p.view, 'x,y');
      p.view.position.set(p.x, p.y);
      const s = this.shadowPos(p, this.shadowLift);
      this.tween(p.shadow, { x: s.x, y: s.y, alpha: 0.35, duration: 0.15 });
    }
  }

  private onPointerMove = (e: FederatedPointerEvent): void => {
    if (e.pointerId === this.activePointer || this.activePointer === null) {
      this.lastPointer = { x: e.global.x, y: e.global.y };
    }
    if (e.pointerId !== this.activePointer) return;
    const et = this.emptyTap;
    if (et && Math.hypot(e.global.x - et.x, e.global.y - et.y) > 10) this.emptyTap = null;
    if (this.dragging) {
      const t = this.lastTap;
      if (t && !t.moved && Math.hypot(e.global.x - t.x, e.global.y - t.y) > 8) t.moved = true;
      const world = this.world.toLocal(e.global);
      for (const o of this.dragging.offsets) {
        o.piece.x = world.x + o.dx;
        o.piece.y = world.y + o.dy;
        o.piece.view.position.set(o.piece.x, o.piece.y);
      }
    } else if (this.panning) {
      this.world.x = this.panning.worldX + (e.global.x - this.panning.startX);
      this.world.y = this.panning.worldY + (e.global.y - this.panning.startY);
    }
  };

  /** Also handles pointercancel (e.g. a touch interrupted by the OS): the group is dropped where it is. */
  private onPointerUp = (e: FederatedPointerEvent): void => {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    this.app.canvas.style.cursor = 'default';
    this.panning = null;
    const drag = this.dragging;
    const t = this.lastTap;
    const tapped = drag && t && !t.moved && t.piece === drag.anchor ? drag.anchor : null;
    const empty = this.emptyTap;
    this.emptyTap = null;
    this.endDrag();
    if (tapped) {
      // A tap, not a drag: select the piece (a second tap on it lets go).
      this.select(this.tapWasSelected || tapped.group.locked ? null : tapped);
    } else if (drag) {
      this.select(null);
    } else if (empty && this.selected && e.type !== 'pointercancel') {
      this.placeSelected(e.global);
    }
  };

  /** Marks the selected piece (and its cluster) with a pulsing gold outline. */
  private select(p: Piece | null): void {
    for (const g of this.selectFx) {
      gsap.killTweensOf(g);
      g.destroy();
    }
    this.selectFx = [];
    this.selected = p && !p.group.locked && this.interactive && !this.frozen ? p : null;
    if (!this.selected) return;
    const width = Math.max(3, Math.max(this.layout.pieceWidth, this.layout.pieceHeight) * 0.07);
    for (const q of this.selected.group.pieces) {
      const mark = new Graphics().poly(q.outline).stroke({ color: 0xffd23f, width, alpha: 1 });
      q.inner.addChild(mark);
      gsap.to(mark, { alpha: 0.4, duration: 0.45, repeat: -1, yoyo: true, ease: 'sine.inOut' });
      this.selectFx.push(mark);
    }
    this.bringToFront(this.selected.group);
  }

  /**
   * Second tap of tap-to-place. On the board: the piece goes in if the tapped cell is where it (or
   * any piece of its cluster) belongs, otherwise it shakes and stays selected. On the table outside
   * the board: the piece moves there. Recorded as a normal drop, so replays and bots see no change.
   */
  private placeSelected(global: { x: number; y: number }): void {
    const p = this.selected;
    if (!p || p.group.locked || !this.interactive || this.frozen) return this.select(null);
    const w = this.world.toLocal(global);
    const { pieceWidth: pw, pieceHeight: ph, width, height } = this.layout;
    const onBoard = w.x >= 0 && w.y >= 0 && w.x < width && w.y < height;
    let x: number;
    let y: number;
    if (onBoard) {
      const fits = p.group.pieces.some(
        (q) => q.r === 0 && w.x >= q.correctX && w.x < q.correctX + pw && w.y >= q.correctY && w.y < q.correctY + ph,
      );
      if (!fits) return this.shake(p.group);
      x = p.correctX;
      y = p.correctY;
    } else {
      x = Math.round((w.x - pw / 2) * 10) / 10;
      y = Math.round((w.y - ph / 2) * 10) / 10;
    }
    this.select(null);
    this.events.onPickUp?.();
    this.emitAction({ k: 'd', i: p.index, x, y });
    this.dropAt(p, x, y);
  }

  /** "Not here": a quick side-to-side wiggle; the piece stays where it was. */
  private shake(group: Group): void {
    const d = Math.max(4, this.layout.pieceWidth * 0.06);
    for (const q of group.pieces) {
      gsap.killTweensOf(q.view, 'x');
      q.view.x = q.x;
      this.tween(q.view, {
        keyframes: [{ x: q.x - d }, { x: q.x + d }, { x: q.x - d / 2 }, { x: q.x }],
        duration: 0.32,
        ease: 'power1.inOut',
      });
    }
  }

  /** Drops the current drag where it is (records a 'd' action). The pointer stays captured. */
  private endDrag(): void {
    if (!this.dragging) return;
    const { group, anchor, starts } = this.dragging;
    this.dragging = null;
    for (const p of group.pieces) {
      const s = this.shadowPos(p, this.shadowRest);
      this.tween(p.shadow, { x: s.x, y: s.y, alpha: 0.45, duration: 0.2 });
    }
    // Round, then move the group rigidly from where it was picked up (exactly what a replay does).
    const x = Math.round(anchor.x * 10) / 10;
    const y = Math.round(anchor.y * 10) / 10;
    for (const st of starts) {
      st.piece.x = st.x;
      st.piece.y = st.y;
    }
    this.emitAction({ k: 'd', i: anchor.index, x, y });
    this.dropAt(anchor, x, y);
  }

  /** Moves the group of piece p so p's core is at (x, y), then resolves the drop. */
  private dropAt(p: Piece, x: number, y: number): void {
    const group = p.group;
    if (group.locked) return;
    this.translateGroup(group, x - p.x, y - p.y);
    this.bringToFront(group);
    this.resolveDrop(group);
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.viewLocked) return;
    const rect = this.app.canvas.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * 0.0015);
    // On a scaled-down screen (core/viewport) the canvas is drawn smaller than its own size.
    const k = this.app.screen.width / Math.max(1, rect.width);
    this.zoomAt((e.clientX - rect.left) * k, (e.clientY - rect.top) * k, factor);
  };

  private zoomAt(sx: number, sy: number, factor: number): void {
    const { table } = this.layout;
    const minScale = Math.min(this.app.screen.width / table.width, this.app.screen.height / table.height) * 0.5;
    const maxScale = 4 * (200 / Math.max(this.layout.pieceWidth, 60));
    const old = this.world.scale.x;
    const next = Math.min(maxScale, Math.max(minScale, old * factor));
    const wx = (sx - this.world.x) / old;
    const wy = (sy - this.world.y) / old;
    this.world.scale.set(next);
    this.world.position.set(sx - wx * next, sy - wy * next);
  }

  /** Top-most loose piece under a world point, using the exact piece outline. */
  private pick(wx: number, wy: number): Piece | null {
    const children = this.looseLayer.children;
    const m = this.layout.margin;
    const pw = this.layout.pieceWidth;
    const ph = this.layout.pieceHeight;
    for (let i = children.length - 1; i >= 0; i--) {
      const view = children[i];
      const piece = this.viewIndex.get(view as Container);
      if (!piece) continue;
      let lx = wx - view.x;
      let ly = wy - view.y;
      if (piece.r) {
        // Undo the rotation around the core centre.
        const dx = lx - pw / 2;
        const dy = ly - ph / 2;
        const c = COS[piece.r];
        const s = SIN[piece.r];
        lx = pw / 2 + dx * c + dy * s;
        ly = ph / 2 - dx * s + dy * c;
      }
      if (lx < -m || ly < -m || lx > pw + m || ly > ph + m) continue;
      if (this.isHidden(piece.group)) continue;
      if (pointInPolygon(piece.outline, lx, ly)) return piece;
    }
    return null;
  }

  // ------------------------------------------------------------ rotation & looks

  private isLooseSingle(p: Piece): boolean {
    return !p.group.locked && p.group.pieces.length === 1;
  }

  private canRotate(p: Piece): boolean {
    return this.isLooseSingle(p);
  }

  private canUserRotate(): boolean {
    return this.layout.rotate === true && this.interactive && !this.frozen && !this.completed;
  }

  private rotateLive(p: Piece): void {
    const r = ((p.r + 1) % 4) as Rot;
    this.emitAction({ k: 'r', i: p.index, r });
    this.setRotation(p, r);
  }

  private setRotation(p: Piece, r: Rot): void {
    const old = p.r;
    if (old === r) return;
    p.r = r;
    const steps = (r - old + 4) % 4;
    gsap.killTweensOf(p.inner);
    p.inner.rotation = old * QUARTER;
    p.shadow.position.copyFrom(this.shadowPos(p, this.shadowRest));
    this.tween(p.inner, {
      rotation: (old + steps) * QUARTER,
      duration: 0.16,
      ease: 'power2.out',
      onComplete: () => {
        p.inner.rotation = p.r * QUARTER;
      },
    });
    // Upright again: it may fit right where it lies.
    if (r === 0) this.resolveDrop(p.group);
  }

  /** Shadow offset inside the rotated inner container so it always falls down-right on screen. */
  private shadowPos(p: Piece, lift: number): { x: number; y: number } {
    const m = this.layout.margin;
    const ox = lift;
    const oy = lift * 1.3;
    const c = COS[p.r];
    const s = SIN[p.r];
    return { x: -m + ox * c + oy * s, y: -m - ox * s + oy * c };
  }

  private isHidden(group: Group): boolean {
    return this.edgesOnly && !group.locked && !group.pieces.some((p) => this.isEdgePiece(p.index));
  }

  /** Applies the edges-only fade and frozen tint to every piece. */
  private refreshLooks(): void {
    const hidden = new Map<Group, boolean>();
    for (const p of this.pieces) {
      let h = hidden.get(p.group);
      if (h === undefined) hidden.set(p.group, (h = this.isHidden(p.group)));
      const a = h ? HIDDEN_ALPHA : 1;
      if (p.alphaTarget !== a) {
        p.alphaTarget = a;
        this.tween(p.view, { alpha: a, duration: 0.25 });
      }
      p.sprite.tint = this.frozen && !p.group.locked ? ICE_TINT : 0xffffff;
    }
  }

  private doScramble(n: number, seed: number): void {
    const cand = this.pieces.filter((p) => this.isLooseSingle(p));
    const rng = new Rng(seed >>> 0);
    const k = Math.min(Math.max(0, Math.floor(n) || 0), cand.length);
    for (let j = 0; j < k; j++) {
      // Partial Fisher-Yates: deterministic pick from seed.
      const sw = j + Math.floor(rng.next() * (cand.length - j));
      [cand[j], cand[sw]] = [cand[sw], cand[j]];
      const p = cand[j];
      const pos = randomTablePosition(this.layout, rng);
      p.x = pos.x;
      p.y = pos.y;
      this.bringToFront(p.group);
      this.tween(p.view, { x: p.x, y: p.y, duration: 0.6, delay: j * 0.02, ease: 'power3.inOut' });
    }
  }

  private emitAction(a: JigsawAction): void {
    this.events.onAction?.(a);
  }

  private bringToFront(group: Group): void {
    if (group.locked) return;
    for (const p of group.pieces) this.looseLayer.addChild(p.view);
  }

  // ------------------------------------------------------------ rules

  private resolveDrop(group: Group): void {
    let current = group;
    let joined = false;

    // 1) Join with neighbouring pieces/clusters (possibly several in a row).
    for (let guard = 0; guard < 16; guard++) {
      const match = this.findNeighbourMatch(current);
      if (!match) break;
      const { mine, other } = match;
      const dx = other.x - (other.correctX - mine.correctX) - mine.x;
      const dy = other.y - (other.correctY - mine.correctY) - mine.y;
      this.translateGroup(current, dx, dy);
      this.events.onLink?.(mine.index, other.index);
      this.sparkle(mine.x + (other.x - mine.x) / 2 + this.layout.pieceWidth / 2, mine.y + (other.y - mine.y) / 2 + this.layout.pieceHeight / 2);
      current = this.merge(other.group, current);
      joined = true;
      if (current.locked) break;
    }

    // 2) Lock onto the board when close to the solved position.
    let locked = current.locked;
    if (!current.locked) {
      const p = current.pieces.find((q) => q.r === 0 && Math.hypot(q.x - q.correctX, q.y - q.correctY) < this.snapDist);
      if (p) {
        this.translateGroup(current, p.correctX - p.x, p.correctY - p.y);
        this.events.onLink?.(p.index, -1);
        current = this.merge(this.boardGroup, current);
        locked = true;
      }
    }

    this.animateToData(current);
    if (locked) {
      this.onLocked();
      this.events.onSnap?.('board');
    } else if (joined) {
      this.events.onSnap?.('join');
    }
    // A fully assembled puzzle floating off-board glides into place. This must run
    // before emitProgress(), which marks the puzzle completed on the final join.
    if (!this.completed && this.groups.size === 1 && !this.boardGroup.pieces.length) {
      const only = [...this.groups][0];
      const p = only.pieces[0];
      this.translateGroup(only, p.correctX - p.x, p.correctY - p.y);
      this.events.onLink?.(p.index, -1);
      this.merge(this.boardGroup, only);
      this.animateToData(this.boardGroup, 0.6);
      this.onLocked();
    }

    this.refreshLooks();
    // The selected piece may have joined a cluster or gone onto the board meanwhile.
    if (this.selected && (joined || locked)) this.select(this.selected);
    if (joined || locked) this.emitProgress();
  }

  private findNeighbourMatch(group: Group): { mine: Piece; other: Piece } | null {
    for (const mine of group.pieces) {
      if (mine.r) continue;
      for (const ni of neighbours(this.layout, mine.index)) {
        const other = this.pieces[ni];
        if (other.group === group || other.r) continue;
        const ex = other.correctX - mine.correctX;
        const ey = other.correctY - mine.correctY;
        if (Math.hypot(other.x - mine.x - ex, other.y - mine.y - ey) < this.snapDist) return { mine, other };
      }
    }
    return null;
  }

  private translateGroup(group: Group, dx: number, dy: number): void {
    for (const p of group.pieces) {
      p.x += dx;
      p.y += dy;
    }
  }

  /** Merge `source` into `target` (target survives). */
  private merge(target: Group, source: Group): Group {
    if (target === source) return target;
    for (const p of source.pieces) {
      p.group = target;
      target.pieces.push(p);
    }
    this.groups.delete(source);
    if (target !== this.boardGroup) this.groups.add(target);
    return target;
  }

  private animateToData(group: Group, duration = 0.14): void {
    for (const p of group.pieces) {
      this.tween(p.view, { x: p.x, y: p.y, duration, ease: 'power2.out' });
    }
  }

  private onLocked(): void {
    let sparkles = 0;
    for (const p of this.boardGroup.pieces) {
      if (p.view.parent === this.lockedLayer) continue;
      this.lockedLayer.addChild(p.view);
      this.tween(p.shadow, { alpha: 0, duration: 0.3 });
      if (sparkles++ < 24) this.sparkle(p.correctX + this.layout.pieceWidth / 2, p.correctY + this.layout.pieceHeight / 2, 5);
    }
  }

  private emitProgress(): void {
    const total = this.pieces.length;
    const clusters = this.groups.size + (this.boardGroup.pieces.length ? 1 : 0);
    const connected = total - clusters;
    this.events.onProgress?.(connected, total - 1);
    if (!this.completed && connected === total - 1) {
      this.completed = true;
      this.interactive = false;
      this.celebrate();
      this.events.onComplete?.();
    }
  }

  private isEdgePiece(index: number): boolean {
    return this.layout.pieces[index].isEdge;
  }

  // ------------------------------------------------------------ effects

  private tween(target: gsap.TweenTarget, vars: gsap.TweenVars): void {
    if (this.destroyed) return;
    if (this.instant) {
      // Jump straight to the end values.
      const skip = new Set(['duration', 'delay', 'ease', 'onComplete', 'onInterrupt']);
      const props = Object.keys(vars).filter((k) => !skip.has(k));
      gsap.killTweensOf(target, props.join(','));
      for (const k of props) (target as Record<string, unknown>)[k] = vars[k];
      (vars.onComplete as (() => void) | undefined)?.();
      return;
    }
    const done = vars.onComplete as (() => void) | undefined;
    const t: gsap.core.Tween = gsap.to(target, {
      ...vars,
      onComplete: () => {
        this.live.delete(t);
        done?.();
      },
      // Killed early (e.g. killTweensOf when a piece is picked up).
      onInterrupt: () => {
        this.live.delete(t);
      },
    });
    this.live.add(t);
  }

  private later(delay: number, fn: () => void): void {
    if (this.destroyed) return;
    const t: gsap.core.Tween = gsap.delayedCall(delay, () => {
      this.live.delete(t);
      fn();
    });
    this.live.add(t);
  }

  private sparkle(x: number, y: number, count = 9): void {
    if (!this.sparkTexture || this.instant) return;
    const size = Math.max(this.layout.pieceWidth, this.layout.pieceHeight);
    for (let i = 0; i < count; i++) {
      const s = new Sprite(this.sparkTexture);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.position.set(x, y);
      const scale = (size / 64) * (0.15 + Math.random() * 0.25);
      s.scale.set(scale);
      this.fxLayer.addChild(s);
      const angle = Math.random() * Math.PI * 2;
      const dist = size * (0.3 + Math.random() * 0.5);
      // Both tweens share one duration so the scale tween never outlives the sprite.
      const duration = 0.5 + Math.random() * 0.4;
      this.tween(s.scale, { x: scale * 0.3, y: scale * 0.3, duration });
      this.tween(s, {
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        duration,
        ease: 'power2.out',
        onComplete: () => {
          gsap.killTweensOf(s.scale);
          s.destroy();
        },
      });
    }
  }

  private celebrate(): void {
    const { width, height } = this.layout;
    for (let i = 0; i < 40; i++) {
      this.later(i * 0.03, () => this.sparkle(Math.random() * width, Math.random() * height, 6));
    }
    this.fitView(true);
  }
}
