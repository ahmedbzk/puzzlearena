import { ChangeDetectionStrategy, Component } from '@angular/core';

interface Floater {
  glyph: string;
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
}

const GLYPHS = ['🧩', '🧩', '🧩', '7', '3', '9', '🃏', '🧩', '5', '🂡'];

/**
 * Slow, calm moving background for the menu screens: drifting colour blobs
 * and faint game symbols rising upwards. Pure CSS animation (GPU transforms),
 * no work for Angular after the first render.
 */
@Component({
  selector: 'app-animated-bg',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="blob b1"></div>
    <div class="blob b2"></div>
    <div class="blob b3"></div>
    @for (f of floaters; track $index) {
      <span
        class="floater"
        [style.left.%]="f.left"
        [style.font-size.px]="f.size"
        [style.animation-duration.s]="f.duration"
        [style.animation-delay.s]="f.delay"
        [style.--drift.px]="f.drift"
        [style.--o]="f.opacity"
        >{{ f.glyph }}</span
      >
    }
  `,
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: 0;
        overflow: hidden;
        pointer-events: none;
      }
      .blob {
        position: absolute;
        width: 60vmax;
        height: 60vmax;
        border-radius: 50%;
        filter: blur(60px);
        opacity: 0.35;
        will-change: transform;
      }
      .b1 {
        top: -25vmax;
        left: -15vmax;
        background: radial-gradient(circle, #7c5cff, transparent 65%);
        animation: wander1 28s ease-in-out infinite alternate;
      }
      .b2 {
        bottom: -30vmax;
        right: -20vmax;
        background: radial-gradient(circle, #22d3ee, transparent 65%);
        animation: wander2 34s ease-in-out infinite alternate;
      }
      .b3 {
        top: 20vh;
        left: 35vw;
        width: 45vmax;
        height: 45vmax;
        opacity: 0.22;
        background: radial-gradient(circle, #ec4899, transparent 65%);
        animation: wander3 40s ease-in-out infinite alternate;
      }
      .floater {
        position: absolute;
        bottom: -80px;
        font-weight: 900;
        color: #fff;
        opacity: 0;
        animation-name: rise;
        animation-timing-function: linear;
        animation-iteration-count: infinite;
        will-change: transform, opacity;
      }
      @keyframes rise {
        0% { transform: translate(0, 0) rotate(0deg); opacity: 0; }
        10% { opacity: var(--o); }
        90% { opacity: var(--o); }
        100% { transform: translate(var(--drift), -115vh) rotate(200deg); opacity: 0; }
      }
      @keyframes wander1 {
        to { transform: translate(18vw, 14vh) scale(1.15); }
      }
      @keyframes wander2 {
        to { transform: translate(-16vw, -12vh) scale(1.2); }
      }
      @keyframes wander3 {
        to { transform: translate(-20vw, 10vh) scale(0.85); }
      }
      @media (prefers-reduced-motion: reduce) {
        .blob, .floater { animation: none; }
      }
    `,
  ],
})
export class AnimatedBgComponent {
  readonly floaters: Floater[] = Array.from({ length: 16 }, (_, i) => {
    // Deterministic spread so the layout is the same every visit.
    const r = (n: number) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    const rand = (n: number) => Math.abs(r(n));
    return {
      glyph: GLYPHS[i % GLYPHS.length],
      left: rand(1) * 96,
      size: 26 + rand(2) * 46,
      duration: 26 + rand(3) * 24,
      delay: -rand(4) * 50,
      drift: (rand(5) - 0.5) * 240,
      opacity: 0.06 + rand(6) * 0.08,
    };
  });
}
