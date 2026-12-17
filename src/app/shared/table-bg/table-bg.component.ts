import { mediaUrl } from '../../core/live/live.service';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Animated table themes. A table value "anim:<id>" means one of these; any other value
 * is a plain CSS background (the static themes). Everything moves with transforms and
 * opacity only (GPU-composited), so it stays cheap under the puzzle canvas.
 */
export const TABLE_ANIM_PREFIX = 'anim:';

interface Blob {
  color: string;
  /** Size in vmax. */
  size: number;
  x: number;
  y: number;
  /** Seconds per loop. */
  dur: number;
  delay: number;
}
type ParticleKind = 'star' | 'bubble' | 'petal' | 'ember' | 'snow';
interface TableTheme {
  id: string;
  /** Static base under the moving layers (also the fallback CSS background). */
  base: string;
  blobs: Blob[];
  particles: { kind: ParticleKind; count: number; color: string } | null;
}

const THEMES: TableTheme[] = [
  {
    id: 'aurora',
    base: 'linear-gradient(180deg,#020617,#04121f 60%,#0b1a2e)',
    blobs: [
      { color: '#10b981', size: 70, x: -10, y: -20, dur: 18, delay: 0 },
      { color: '#8b5cf6', size: 60, x: 50, y: -25, dur: 22, delay: -6 },
      { color: '#22d3ee', size: 50, x: 20, y: 0, dur: 26, delay: -12 },
    ],
    particles: { kind: 'star', count: 26, color: '#e0f2fe' },
  },
  {
    id: 'ocean',
    base: 'radial-gradient(ellipse at 50% 0%,#0e7490 0%,#0b3b5c 45%,#031525 100%)',
    blobs: [
      { color: '#38bdf8', size: 45, x: 10, y: -10, dur: 14, delay: 0 },
      { color: '#22d3ee', size: 35, x: 60, y: 10, dur: 17, delay: -5 },
    ],
    particles: { kind: 'bubble', count: 18, color: '#bae6fd' },
  },
  {
    id: 'lava',
    base: 'radial-gradient(ellipse at 50% 100%,#7c2d12 0%,#3b0d0c 50%,#120404 100%)',
    blobs: [
      { color: '#ef4444', size: 50, x: -10, y: 50, dur: 12, delay: 0 },
      { color: '#f97316', size: 45, x: 55, y: 55, dur: 15, delay: -4 },
      { color: '#facc15', size: 25, x: 30, y: 70, dur: 10, delay: -7 },
    ],
    particles: { kind: 'ember', count: 22, color: '#fdba74' },
  },
  {
    id: 'galaxy',
    base: 'radial-gradient(circle at 50% 50%,#1e1b4b 0%,#0b0726 55%,#020010 100%)',
    blobs: [
      { color: '#c026d3', size: 55, x: 0, y: 10, dur: 30, delay: 0 },
      { color: '#4f46e5', size: 60, x: 45, y: 20, dur: 34, delay: -10 },
    ],
    particles: { kind: 'star', count: 40, color: '#fff' },
  },
  {
    id: 'sakura',
    base: 'radial-gradient(ellipse at 50% 30%,#4a1d3f 0%,#2a0f2a 55%,#12060f 100%)',
    blobs: [
      { color: '#f472b6', size: 50, x: 0, y: -10, dur: 20, delay: 0 },
      { color: '#fb7185', size: 40, x: 60, y: 30, dur: 24, delay: -8 },
    ],
    particles: { kind: 'petal', count: 20, color: '#fbcfe8' },
  },
  {
    id: 'snow',
    base: 'radial-gradient(ellipse at 50% 20%,#1e3a5f 0%,#0f1f38 55%,#060d1a 100%)',
    blobs: [{ color: '#93c5fd', size: 50, x: 20, y: -20, dur: 24, delay: 0 }],
    particles: { kind: 'snow', count: 34, color: '#f8fafc' },
  },
];
const BY_ID = new Map(THEMES.map((t) => [t.id, t]));

function themeOf(value: string | null | undefined): TableTheme | null {
  return value?.startsWith(TABLE_ANIM_PREFIX) ? (BY_ID.get(value.slice(TABLE_ANIM_PREFIX.length)) ?? null) : null;
}

/** CSS background for a table value (animated themes give their static base). */
export function tableCss(value: string | null | undefined): string | null {
  if (!value) return null;
  // A picture uploaded in the admin panel.
  if (value.startsWith('img:')) return `center / cover no-repeat url("${mediaUrl(value.slice(4))}"), #0b1020`;
  return themeOf(value)?.base ?? value;
}

/** Fixed pseudo-random spread (same every visit, no Math.random). */
function spread(i: number, mod: number, mul: number): number {
  return (i * mul + 13) % mod;
}

@Component({
  selector: 'app-table-bg',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (theme; as t) {
      @for (b of t.blobs; track $index) {
        <span
          class="blob"
          [style.background]="'radial-gradient(circle, ' + b.color + ' 0%, transparent 70%)'"
          [style.width]="b.size + 'cqmax'"
          [style.height]="b.size + 'cqmax'"
          [style.left.%]="b.x"
          [style.top.%]="b.y"
          [style.animation-duration.s]="b.dur"
          [style.animation-delay.s]="b.delay"
        ></span>
      }
      @if (t.particles; as p) {
        @for (q of particles; track $index) {
          <i
            [class]="'pt ' + p.kind"
            [style.--pc]="p.color"
            [style.left.%]="q.x"
            [style.top.%]="q.y"
            [style.--s]="q.s"
            [style.animation-duration.s]="q.dur"
            [style.animation-delay.s]="q.delay"
          ></i>
        }
      }
    }
  `,
  styles: [
    `
      :host { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; container-type: size; }
      .blob {
        position: absolute;
        border-radius: 50%;
        /* A soft gradient instead of blur() + mix-blend-mode: those re-rendered a screen-sized
           layer every frame and made phones stutter (the market shows several tables at once). */
        opacity: 0.45;
        animation: drift ease-in-out infinite alternate;
        will-change: transform;
      }
      .pt { position: absolute; display: block; will-change: transform, opacity; animation-iteration-count: infinite; }
      .star {
        width: calc(var(--s) * 3px);
        height: calc(var(--s) * 3px);
        border-radius: 50%;
        background: var(--pc);
        box-shadow: 0 0 6px var(--pc);
        animation-name: twinkle;
        animation-timing-function: ease-in-out;
      }
      .bubble {
        width: calc(var(--s) * 9px);
        height: calc(var(--s) * 9px);
        border-radius: 50%;
        border: 1.5px solid var(--pc);
        background: radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.5), transparent 60%);
        opacity: 0.55;
        animation-name: rise;
        animation-timing-function: linear;
      }
      .ember {
        width: calc(var(--s) * 4px);
        height: calc(var(--s) * 4px);
        border-radius: 50%;
        background: var(--pc);
        box-shadow: 0 0 10px #f97316, 0 0 3px #fde047;
        animation-name: rise;
        animation-timing-function: ease-in;
      }
      .petal {
        width: calc(var(--s) * 10px);
        height: calc(var(--s) * 7px);
        border-radius: 80% 0 80% 0;
        background: var(--pc);
        opacity: 0.8;
        animation-name: fall;
        animation-timing-function: linear;
      }
      .snow {
        width: calc(var(--s) * 5px);
        height: calc(var(--s) * 5px);
        border-radius: 50%;
        background: var(--pc);
        opacity: 0.85;
        animation-name: fall;
        animation-timing-function: linear;
      }
      @keyframes drift {
        from { transform: translate(0, 0); }
        to { transform: translate(30%, 22%); }
      }
      @keyframes twinkle {
        0%, 100% { opacity: 0.15; transform: scale(0.6); }
        50% { opacity: 1; transform: scale(1.2); }
      }
      @keyframes rise {
        from { transform: translate(0, 0); opacity: 0; }
        10% { opacity: 0.9; }
        to { transform: translate(4cqw, -115cqh); opacity: 0; }
      }
      @keyframes fall {
        from { transform: translate(0, 0) rotate(0); }
        to { transform: translate(-10cqw, 125cqh) rotate(540deg); }
      }
      @media (prefers-reduced-motion: reduce) {
        .blob, .pt { animation: none; }
      }
    `,
  ],
})
export class TableBgComponent {
  theme: TableTheme | null = null;
  particles: { x: number; y: number; s: number; dur: number; delay: number }[] = [];

  @Input() set value(v: string | null | undefined) {
    this.theme = themeOf(v);
    const p = this.theme?.particles;
    if (!p) {
      this.particles = [];
      return;
    }
    const falling = p.kind === 'petal' || p.kind === 'snow';
    const rising = p.kind === 'bubble' || p.kind === 'ember';
    // Phones get half the particles: each one is its own moving layer.
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    this.particles = Array.from({ length: coarse ? Math.ceil(p.count / 2) : p.count }, (_, i) => ({
      x: spread(i, 100, 37),
      // Falling things start above the screen, rising ones below; stars sit anywhere.
      y: falling ? -10 : rising ? 100 + spread(i, 10, 3) : spread(i, 100, 53),
      s: 0.6 + spread(i, 9, 4) / 8,
      dur: (p.kind === 'star' ? 2 : 9) + spread(i, 9, 5),
      delay: -spread(i, 17, 7),
    }));
  }
}
