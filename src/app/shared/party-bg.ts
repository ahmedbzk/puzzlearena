import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/** One drifting puzzle piece in the lobby background. */
interface BgPiece {
  x: number;
  y: number;
  size: number;
  /** Seconds for one drift loop. */
  dur: number;
  delay: number;
  rot: number;
  color: string;
}

/** A classic jigsaw piece (two tabs out, two in) in a 100×100 box. */
export const PIECE_PATH =
  'M18 30 H38 C34 20 40 12 50 12 C60 12 66 20 62 30 H82 V50 C92 46 98 52 98 60 C98 68 92 74 82 70 V90 H62 C66 80 60 74 50 74 C40 74 34 80 38 90 H18 V70 C28 74 34 68 34 60 C34 52 28 46 18 50 Z';

const COLORS = ['#7c5cff', '#22d3ee', '#f472b6', '#facc15', '#4ade80', '#fb923c', '#a78bfa', '#38bdf8'];

/** Fixed layout (no randomness, so the background doesn't jump between visits). */
export const BG_PIECES: BgPiece[] = Array.from({ length: 16 }, (_, i) => ({
  x: (i * 37 + 7) % 100,
  y: (i * 53 + 11) % 100,
  size: 40 + ((i * 29) % 70),
  dur: 18 + ((i * 7) % 16),
  delay: -((i * 3.7) % 20),
  rot: (i * 47) % 360,
  color: COLORS[i % COLORS.length],
}));

/**
 * Moving lobby background: a slowly shifting gradient, soft glowing blobs and
 * puzzle pieces drifting upward. Pure CSS animation (GPU-friendly transforms).
 */
@Component({
  selector: 'app-party-bg',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sky" [style.--accent]="accent"></div>
    <span class="blob b1"></span>
    <span class="blob b2"></span>
    <span class="blob b3"></span>
    @for (p of pieces; track $index) {
      @if (kindOf($index) === 'digit') {
        <span class="piece tile digit" [style.left.%]="p.x" [style.top.%]="p.y" [style.--sz.px]="p.size" [style.animation-duration.s]="p.dur" [style.animation-delay.s]="p.delay" [style.--r]="p.rot + 'deg'" [style.color]="p.color">{{ ($index % 9) + 1 }}</span>
      } @else if (kindOf($index) === 'card') {
        <span class="piece tile card" [style.left.%]="p.x" [style.top.%]="p.y" [style.--sz.px]="p.size" [style.animation-duration.s]="p.dur" [style.animation-delay.s]="p.delay" [style.--r]="p.rot + 'deg'" [style.--cc]="p.color">{{ faces[$index % faces.length] }}</span>
      } @else {
      <svg
        class="piece"
        viewBox="0 0 100 100"
        [style.left.%]="p.x"
        [style.top.%]="p.y"
        [style.width.px]="p.size"
        [style.animation-duration.s]="p.dur"
        [style.animation-delay.s]="p.delay"
        [style.--r]="p.rot + 'deg'"
      >
        <path [attr.d]="path" [attr.fill]="p.color" />
      </svg>
      }
    }
    <div class="grain"></div>
  `,
  styles: [
    `
      :host {
        position: absolute;
        inset: 0;
        overflow: hidden;
        pointer-events: none;
        z-index: 0;
      }
      /* The colour wash pans by moving a wide layer (transform runs on the GPU);
         animating background-position repainted the whole screen on every frame. */
      .sky {
        position: absolute;
        top: -20%;
        left: -20%;
        width: 420%;
        height: 140%;
        background: linear-gradient(125deg, #0b1336, #1e3a8a, #312e81, #0e7490, #1e1b4b, #0b1336) 50% 50% / 100% 300%;
        will-change: transform;
        animation: sky 26s ease-in-out infinite;
      }
      .blob {
        position: absolute;
        width: calc(var(--vmax) * 46);
        height: calc(var(--vmax) * 46);
        border-radius: 50%;
        filter: blur(70px);
        opacity: 0.45;
        mix-blend-mode: screen;
      }
      .b1 { background: var(--accent, #7c5cff); left: calc(var(--vmax) * -12); top: calc(var(--vmax) * -10); animation: drift1 22s ease-in-out infinite; }
      .b2 { background: #22d3ee; right: calc(var(--vmax) * -14); top: calc(var(--vh) * 20); opacity: 0.3; animation: drift2 28s ease-in-out infinite; }
      .b3 { background: #f472b6; left: calc(var(--vw) * 30); bottom: calc(var(--vmax) * -20); opacity: 0.28; animation: drift1 34s ease-in-out infinite reverse; }
      .piece {
        position: absolute;
        opacity: 0.22;
        filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.35));
        animation: float linear infinite;
      }
      /* Sudoku digits and memory cards, floating like the puzzle pieces. */
      .tile {
        display: grid;
        place-items: center;
        width: var(--sz);
        height: var(--sz);
        border-radius: 22%;
        font-weight: 900;
        font-size: calc(var(--sz) * 0.55);
        line-height: 1;
        background: rgba(255, 255, 255, 0.92);
      }
      .card {
        width: calc(var(--sz) * 0.75);
        border-radius: 14%;
        font-size: calc(var(--sz) * 0.38);
        background: linear-gradient(160deg, color-mix(in srgb, var(--cc) 75%, #fff), var(--cc));
        box-shadow: inset 0 0 0 3px rgba(255, 255, 255, 0.6);
      }
      .grain {
        position: absolute;
        inset: 0;
        background: radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1.2px) 0 0 / 22px 22px;
        mask-image: radial-gradient(ellipse at center, transparent 30%, #000 90%);
      }
      @keyframes sky {
        0%, 100% { transform: translateX(0); }
        50% { transform: translateX(-66.667%); }
      }
      @keyframes drift1 {
        0%, 100% { transform: translate(0, 0) scale(1); }
        50% { transform: translate(calc(var(--vw) * 18), calc(var(--vh) * 12)) scale(1.15); }
      }
      @keyframes drift2 {
        0%, 100% { transform: translate(0, 0) scale(1); }
        50% { transform: translate(calc(var(--vw) * -16), calc(var(--vh) * -10)) scale(0.9); }
      }
      @keyframes float {
        from { transform: translateY(calc(var(--vh) * 30)) rotate(var(--r)); }
        to { transform: translateY(calc(var(--vh) * -40)) rotate(calc(var(--r) + 140deg)); }
      }
      @media (prefers-reduced-motion: reduce) {
        .sky, .blob, .piece { animation: none; }
      }
    `,
  ],
})
export class PartyBgComponent {
  /** Mode colour for the main glow. */
  @Input() accent = '#7c5cff';
  /** What floats in the background: puzzle pieces, sudoku digits, memory cards, or a mix. */
  @Input() theme: 'jigsaw' | 'sudoku' | 'memory' | 'mix' = 'jigsaw';
  readonly faces = ['🍓', '⭐', '🌻', '🐱', '🍀', '💎', '🎈', '🦋'];

  kindOf(i: number): 'piece' | 'digit' | 'card' {
    if (this.theme === 'sudoku') return i % 3 === 0 ? 'piece' : 'digit';
    if (this.theme === 'memory') return i % 3 === 0 ? 'piece' : 'card';
    if (this.theme === 'mix') return (['piece', 'digit', 'card'] as const)[i % 3];
    return 'piece';
  }
  readonly pieces = BG_PIECES;
  readonly path = PIECE_PATH;
}
