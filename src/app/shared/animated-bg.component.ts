import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, viewChildren } from '@angular/core';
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
 * and faint game symbols rising upwards. Phones must be able to run it for free, so:
 * - the blobs are soft radial gradients that only move (no blur filter, no scaling: a
 *   60px blur over a screen-sized layer re-rasterised every frame took phones to ~10 fps);
 * - the symbols are animated with the Web Animations API using plain numbers. CSS keyframes
 *   that read var(--drift) etc. can't run on the compositor and restyled the page every frame.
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
        #fl
        [style.left.%]="f.left"
        [style.font-size.px]="f.size"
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
        opacity: 0.35;
        will-change: transform;
      }
      .b1 {
        top: calc(var(--vmax) * -25);
        left: calc(var(--vmax) * -15);
        background: radial-gradient(circle, #7c5cff, rgba(124, 92, 255, 0.35) 35%, transparent 70%);
        animation: wander1 28s ease-in-out infinite alternate;
      }
      .b2 {
        bottom: calc(var(--vmax) * -30);
        right: calc(var(--vmax) * -20);
        background: radial-gradient(circle, #22d3ee, rgba(34, 211, 238, 0.35) 35%, transparent 70%);
        animation: wander2 34s ease-in-out infinite alternate;
      }
      .b3 {
        top: calc(var(--vh) * 20);
        left: calc(var(--vw) * 35);
        width: calc(var(--vmax) * 45);
        height: calc(var(--vmax) * 45);
        opacity: 0.22;
        background: radial-gradient(circle, #ec4899, rgba(236, 72, 153, 0.35) 35%, transparent 70%);
        animation: wander3 40s ease-in-out infinite alternate;
      }
      .floater {
        position: absolute;
        bottom: -80px;
        font-weight: 900;
        color: #fff;
        opacity: 0;
        will-change: transform, opacity;
      }
      @keyframes wander1 {
        to { transform: translate(18vw, 14vh); }
      }
      @keyframes wander2 {
        to { transform: translate(-16vw, -12vh); }
      }
      @keyframes wander3 {
        to { transform: translate(-20vw, 10vh); }
      }
      @media (prefers-reduced-motion: reduce) {
        .blob { animation: none; }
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly els = viewChildren<ElementRef<HTMLElement>>('fl');
  private readonly started = new WeakSet<HTMLElement>();

  constructor() {
    // Each symbol gets its rise once; changing the game only swaps the text, the motion carries on.
    effect(() => {
      const els = this.els();
      if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const rise = (this.host.clientHeight || 620) * 1.15 + 80;
      els.forEach(({ nativeElement: el }, i) => {
        const f = this.layout[i];
        if (!f || this.started.has(el) || !el.animate) return;
        this.started.add(el);
        el.animate(
          [
            { transform: 'translate(0px, 0px) rotate(0deg)', opacity: 0, offset: 0 },
            { opacity: f.opacity, offset: 0.1 },
            { opacity: f.opacity, offset: 0.9 },
            { transform: `translate(${f.drift.toFixed(1)}px, ${(-rise).toFixed(0)}px) rotate(200deg)`, opacity: 0, offset: 1 },
          ],
          { duration: f.duration * 1000, delay: f.delay * 1000, iterations: Infinity, easing: 'linear' },
        );
      });
    });
  }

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
