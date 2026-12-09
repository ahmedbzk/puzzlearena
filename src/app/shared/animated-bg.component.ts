import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { GameId } from '../core/api/api.service';
import { BackgroundGameService } from '../core/background-game.service';

interface Floater {
  glyph: string;
  left: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
}

/** Mixed symbols for screens that belong to no single game (lobby, market, profile). */
const MIXED = ['🧩', '🧩', '🧩', '7', '3', '9', '🃏', '🧩', '5', '🂡'];
/** Per-game symbols, so a memory screen never shows sudoku digits and so on. */
const GAME_GLYPHS: Record<GameId, string[]> = {
  jigsaw: ['🧩'],
  sudoku: ['7', '3', '9', '5', '1', '8', '2', '6', '4'],
  memory: ['🃏', '🂡', '🂱', '🃁', '🂾'],
};
/** Routes whose second segment names the game: /oyun/memory, /siralama/sudoku, /egitim/jigsaw. */
const GAME_ROUTES = ['oyun', 'siralama', 'egitim'];

function gameFromUrl(url: string): GameId | null {
  const [, first, second] = url.split('?')[0].split('/');
  return GAME_ROUTES.includes(first) && second && second in GAME_GLYPHS ? (second as GameId) : null;
}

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
    @for (f of floaters(); track $index) {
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
        width: calc(var(--vmax) * 60);
        height: calc(var(--vmax) * 60);
        border-radius: 50%;
        filter: blur(60px);
        opacity: 0.35;
        will-change: transform;
      }
      .b1 {
        top: calc(var(--vmax) * -25);
        left: calc(var(--vmax) * -15);
        background: radial-gradient(circle, #7c5cff, transparent 65%);
        animation: wander1 28s ease-in-out infinite alternate;
      }
      .b2 {
        bottom: calc(var(--vmax) * -30);
        right: calc(var(--vmax) * -20);
        background: radial-gradient(circle, #22d3ee, transparent 65%);
        animation: wander2 34s ease-in-out infinite alternate;
      }
      .b3 {
        top: calc(var(--vh) * 20);
        left: calc(var(--vw) * 35);
        width: calc(var(--vmax) * 45);
        height: calc(var(--vmax) * 45);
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
        100% { transform: translate(var(--drift), calc(var(--vh) * -115)) rotate(200deg); opacity: 0; }
      }
      @keyframes wander1 {
        to { transform: translate(calc(var(--vw) * 18), calc(var(--vh) * 14)) scale(1.15); }
      }
      @keyframes wander2 {
        to { transform: translate(calc(var(--vw) * -16), calc(var(--vh) * -12)) scale(1.2); }
      }
      @keyframes wander3 {
        to { transform: translate(calc(var(--vw) * -20), calc(var(--vh) * 10)) scale(0.85); }
      }
      @media (prefers-reduced-motion: reduce) {
        .blob, .floater { animation: none; }
      }
    `,
  ],
})
export class AnimatedBgComponent {
  private router = inject(Router);
  private override = inject(BackgroundGameService).game;
  private readonly urlGame = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => gameFromUrl(e.urlAfterRedirects)),
    ),
    { initialValue: gameFromUrl(this.router.url) },
  );
  /** The game this screen belongs to: set by the page (match result, daily game) or read from the URL. */
  private readonly glyphs = computed(() => {
    const game = this.override() ?? this.urlGame();
    return game ? GAME_GLYPHS[game] : MIXED;
  });

  readonly floaters = computed(() => this.layout.map((f, i) => ({ ...f, glyph: this.glyphs()[i % this.glyphs().length] })));

  private readonly layout: Floater[] = Array.from({ length: 16 }, (_, i) => {
    // Deterministic spread so the layout is the same every visit.
    const r = (n: number) => (Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1;
    const rand = (n: number) => Math.abs(r(n));
    return {
      glyph: '',
      left: rand(1) * 96,
      size: 26 + rand(2) * 46,
      duration: 26 + rand(3) * 24,
      delay: -rand(4) * 50,
      drift: (rand(5) - 0.5) * 240,
      opacity: 0.06 + rand(6) * 0.08,
    };
  });
}
