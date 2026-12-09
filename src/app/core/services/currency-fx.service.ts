import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { viewH, viewScale, viewW } from '../viewport';
import { AuthService } from './auth.service';

export type FxKind = 'coins' | 'gems' | 'energy';

/** One icon flying from the middle of the screen into a HUD counter. */
export interface FxFlyer {
  id: number;
  /** Icon name in src/assets/icons. */
  icon: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  delay: number;
}

/** A "-1" label rising next to a counter that went down. */
export interface FxLoss {
  id: number;
  text: string;
  x: number;
  y: number;
}

const KINDS: FxKind[] = ['coins', 'gems', 'energy'];
const ICONS: Record<FxKind, string> = { coins: 'coin', gems: 'gem', energy: 'energy' };
/** How long the icons fly before the number starts counting. */
const FLIGHT_MS = 650;
const COUNT_MS = 900;

/**
 * Animated HUD counters: when gold, gems or energy change, the shown number counts to the
 * new value, the counter pops, and on a gain icons fly into it from the middle of the screen.
 * A change that happens while no counter is on screen (during a match) waits and plays when
 * one appears, so match rewards are seen on the way back to the lobby.
 */
@Injectable({ providedIn: 'root' })
export class CurrencyFxService {
  private auth = inject(AuthService);

  private readonly shown: Record<FxKind, ReturnType<typeof signal<number | null>>> = {
    coins: signal<number | null>(null),
    gems: signal<number | null>(null),
    energy: signal<number | null>(null),
  };
  /** Counters currently animating (pop + glow). */
  readonly active = signal<Record<FxKind, 'up' | 'down' | null>>({ coins: null, gems: null, energy: null });
  readonly flyers = signal<FxFlyer[]>([]);
  readonly losses = signal<FxLoss[]>([]);

  private targets: Record<FxKind, Set<HTMLElement>> = { coins: new Set(), gems: new Set(), energy: new Set() };
  private running: Partial<Record<FxKind, number>> = {};
  private userId: number | null = null;
  private seq = 0;

  private readonly actual = {
    coins: computed(() => this.auth.user()?.coins ?? 0),
    gems: computed(() => this.auth.user()?.gems ?? 0),
    energy: computed(() => this.auth.user()?.energy?.current ?? 0),
  };

  constructor() {
    effect(() => {
      const u = this.auth.user();
      KINDS.forEach((k) => this.actual[k]());
      untracked(() => {
        // A different account (or logout): show its numbers as they are, no animation.
        if ((u?.id ?? null) !== this.userId) {
          this.userId = u?.id ?? null;
          KINDS.forEach((k) => this.reset(k));
          return;
        }
        KINDS.forEach((k) => this.sync(k));
      });
    });
  }

  /** The number a counter should show right now. */
  value(kind: FxKind): number {
    return this.shown[kind]() ?? this.actual[kind]();
  }

  /** A counter element appeared (FxTargetDirective); returns the unregister function. */
  register(kind: FxKind, el: HTMLElement): () => void {
    this.targets[kind].add(el);
    // Let the page settle (transition curtain, layout) before playing a waiting change.
    const t = setTimeout(() => this.sync(kind), 450);
    return () => {
      clearTimeout(t);
      this.targets[kind].delete(el);
    };
  }

  private reset(kind: FxKind): void {
    if (this.running[kind]) cancelAnimationFrame(this.running[kind]!);
    this.running[kind] = undefined;
    this.shown[kind].set(this.auth.user() ? this.actual[kind]() : null);
  }

  private visibleTarget(kind: FxKind): HTMLElement | null {
    for (const el of this.targets[kind]) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) return el;
    }
    return null;
  }

  private sync(kind: FxKind): void {
    const from = this.shown[kind]();
    const to = this.actual[kind]();
    if (from === null) {
      this.shown[kind].set(to);
      return;
    }
    if (from === to || this.running[kind]) return;
    const target = this.visibleTarget(kind);
    if (!target) return; // plays later, when a counter is on screen
    this.play(kind, from, to, target);
  }

  private play(kind: FxKind, from: number, to: number, target: HTMLElement): void {
    const up = to > from;
    const k = viewScale();
    const br = target.getBoundingClientRect();
    // Screen pixels → the app's own (scaled-down on phones, see core/viewport).
    const r = { left: br.left / k, top: br.top / k, width: br.width / k, height: br.height / k, bottom: br.bottom / k };
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    let wait = 0;
    if (up) {
      // A handful of icons from the middle of the screen into the counter.
      const n = Math.min(8, Math.max(3, Math.ceil(Math.log2(to - from + 1)) + 2));
      const sx = viewW() / 2;
      const sy = viewH() / 2;
      const batch: FxFlyer[] = Array.from({ length: n }, (_, i) => {
        const x = sx + (Math.random() - 0.5) * 160;
        const y = sy + (Math.random() - 0.5) * 120;
        return { id: ++this.seq, icon: ICONS[kind], x, y, dx: tx - x, dy: ty - y, delay: i * 70 };
      });
      this.flyers.update((f) => [...f, ...batch]);
      const ids = new Set(batch.map((b) => b.id));
      setTimeout(() => this.flyers.update((f) => f.filter((x) => !ids.has(x.id))), FLIGHT_MS + n * 70 + 100);
      wait = FLIGHT_MS;
    } else {
      const loss: FxLoss = { id: ++this.seq, text: `-${from - to}`, x: tx, y: r.bottom };
      this.losses.update((l) => [...l, loss]);
      setTimeout(() => this.losses.update((l) => l.filter((x) => x.id !== loss.id)), 1200);
    }

    this.running[kind] = -1; // reserved while the icons are in the air
    setTimeout(() => {
      if (this.running[kind] !== -1) return; // reset (account change) while the icons flew
      this.setActive(kind, up ? 'up' : 'down');
      const start = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / COUNT_MS);
        const eased = 1 - Math.pow(1 - p, 3);
        this.shown[kind].set(Math.round(from + (to - from) * eased));
        if (p < 1) {
          this.running[kind] = requestAnimationFrame(step);
          return;
        }
        this.running[kind] = undefined;
        this.setActive(kind, null);
        // The value may have changed again while counting.
        this.sync(kind);
      };
      this.running[kind] = requestAnimationFrame(step);
    }, wait);
  }

  private setActive(kind: FxKind, state: 'up' | 'down' | null): void {
    this.active.update((a) => ({ ...a, [kind]: state }));
  }
}
