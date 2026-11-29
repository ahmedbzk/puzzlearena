import { Application, CanvasSource, Container, FederatedPointerEvent, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import gsap from 'gsap';
import { JigsawLayout, neighbours, pointInPolygon } from '../core/jigsaw-layout';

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
}

interface Piece {
  index: number;
  x: number;
  y: number;
  correctX: number;
  correctY: number;
  outline: number[];
  view: Container;
  shadow: Sprite;
  group: Group;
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

  private dragging: { group: Group; offsets: { piece: Piece; dx: number; dy: number }[] } | null = null;
  private panning: { startX: number; startY: number; worldX: number; worldY: number } | null = null;
  private interactive = false;
  private completed = false;
  private destroyed = false;
  private snapDist = 20;
  private shadowRest = 3;
  private shadowLift = 9;
  private host?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private anim = gsap.context(() => undefined);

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

    this.resizeObserver = new ResizeObserver(() => {
      this.app.stage.hitArea = this.app.screen;
    });
    this.resizeObserver.observe(host);

    this.fitView(false);
    this.emitProgress();
  }

  setInteractive(value: boolean): void {
    this.interactive = value;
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
    const loose = this.pieces.filter((p) => !p.group.locked && p.group.pieces.length === 1 && this.isEdgePiece(p.index));
    const { pieceWidth, pieceHeight, width } = this.layout;
    const perRow = Math.max(1, Math.floor((width * 1.3) / (pieceWidth * 1.35)));
    loose.forEach((p, i) => {
      const col = i % perRow;
      const row = Math.floor(i / perRow);
      p.x = -width * 0.15 + col * pieceWidth * 1.35;
      p.y = -pieceHeight * 1.6 - row * pieceHeight * 1.35;
      this.bringToFront(p.group);
      this.tween(p.view, { x: p.x, y: p.y, duration: 0.5, delay: i * 0.004, ease: 'power3.out' });
    });
  }

  destroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    // Stop every tween/delayed call this engine started before its objects are destroyed.
    this.anim.kill();
    if (this.app.renderer) {
      this.app.canvas?.removeEventListener('wheel', this.onWheel);
      this.app.destroy(true, { children: true, texture: true, textureSource: true });
    }
  }

  // ------------------------------------------------------------ building

  private buildBoard(): void {
    const { width, height } = this.layout;
    const pad = Math.max(this.layout.pieceWidth, this.layout.pieceHeight) * 0.12;
    const frame = new Graphics()
      .roundRect(-pad, -pad, width + pad * 2, height + pad * 2, pad)
      .fill({ color: 0x000000, alpha: 0.28 })
      .roundRect(-pad, -pad, width + pad * 2, height + pad * 2, pad)
      .stroke({ color: 0xffffff, alpha: 0.12, width: Math.max(2, pad * 0.25) })
      .rect(0, 0, width, height)
      .fill({ color: 0x0b0f1f, alpha: 0.55 });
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
      const shadow = new Sprite(tex);
      shadow.tint = 0x000000;
      shadow.alpha = 0.45;
      shadow.position.set(-m + this.shadowRest, -m + this.shadowRest * 1.3);
      const sprite = new Sprite(tex);
      sprite.position.set(-m, -m);
      view.addChild(shadow, sprite);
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
        shadow,
        group,
      };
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
    const world = this.world.toLocal(e.global);
    const piece = e.button === 0 && this.interactive ? this.pick(world.x, world.y) : null;

    if (!piece) {
      this.panning = { startX: e.global.x, startY: e.global.y, worldX: this.world.x, worldY: this.world.y };
      this.app.canvas.style.cursor = 'grabbing';
      return;
    }

    const group = piece.group;
    this.bringToFront(group);
    this.dragging = {
      group,
      offsets: group.pieces.map((p) => ({ piece: p, dx: p.x - world.x, dy: p.y - world.y })),
    };
    for (const p of group.pieces) {
      gsap.killTweensOf(p.view);
      p.view.position.set(p.x, p.y);
      this.tween(p.shadow, {
        x: -this.layout.margin + this.shadowLift,
        y: -this.layout.margin + this.shadowLift * 1.3,
        alpha: 0.35,
        duration: 0.15,
      });
    }
    this.app.canvas.style.cursor = 'grabbing';
    this.events.onPickUp?.();
  };

  private onPointerMove = (e: FederatedPointerEvent): void => {
    if (this.dragging) {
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

  private onPointerUp = (): void => {
    this.app.canvas.style.cursor = 'default';
    this.panning = null;
    if (!this.dragging) return;
    const group = this.dragging.group;
    this.dragging = null;
    for (const p of group.pieces) {
      this.tween(p.shadow, {
        x: -this.layout.margin + this.shadowRest,
        y: -this.layout.margin + this.shadowRest * 1.3,
        alpha: 0.45,
        duration: 0.2,
      });
    }
    this.resolveDrop(group);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.app.canvas.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * 0.0015);
    this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, factor);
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
      const lx = wx - view.x;
      const ly = wy - view.y;
      if (lx < -m || ly < -m || lx > pw + m || ly > ph + m) continue;
      const piece = this.viewIndex.get(view as Container);
      if (piece && pointInPolygon(piece.outline, lx, ly)) return piece;
    }
    return null;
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
      this.sparkle(mine.x + (other.x - mine.x) / 2 + this.layout.pieceWidth / 2, mine.y + (other.y - mine.y) / 2 + this.layout.pieceHeight / 2);
      current = this.merge(other.group, current);
      joined = true;
      if (current.locked) break;
    }

    // 2) Lock onto the board when close to the solved position.
    let locked = current.locked;
    if (!current.locked) {
      const p = current.pieces.find((q) => Math.hypot(q.x - q.correctX, q.y - q.correctY) < this.snapDist);
      if (p) {
        this.translateGroup(current, p.correctX - p.x, p.correctY - p.y);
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
    if (joined || locked) this.emitProgress();

    // A fully assembled puzzle floating off-board glides into place.
    if (!this.completed && this.groups.size === 1 && !this.boardGroup.pieces.length) {
      const only = [...this.groups][0];
      const p = only.pieces[0];
      this.translateGroup(only, p.correctX - p.x, p.correctY - p.y);
      this.merge(this.boardGroup, only);
      this.animateToData(this.boardGroup, 0.6);
      this.onLocked();
      this.emitProgress();
    }
  }

  private findNeighbourMatch(group: Group): { mine: Piece; other: Piece } | null {
    for (const mine of group.pieces) {
      for (const ni of neighbours(this.layout, mine.index)) {
        const other = this.pieces[ni];
        if (other.group === group) continue;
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
    this.anim.add(() => gsap.to(target, vars));
  }

  private later(delay: number, fn: () => void): void {
    if (this.destroyed) return;
    this.anim.add(() => gsap.delayedCall(delay, fn));
  }

  private sparkle(x: number, y: number, count = 9): void {
    if (!this.sparkTexture) return;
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
      this.tween(s, {
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        alpha: 0,
        duration: 0.5 + Math.random() * 0.4,
        ease: 'power2.out',
        onComplete: () => s.destroy(),
      });
      this.tween(s.scale, { x: scale * 0.3, y: scale * 0.3, duration: 0.8 });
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
