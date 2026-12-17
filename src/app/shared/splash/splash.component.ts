import { Component, effect, inject, signal, untracked } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SoundService } from '../../core/services/sound.service';
import { TranslatePipe } from '../../core/i18n/i18n.service';
import { AvatarComponent } from '../avatar.component';
import { LogoComponent } from '../logo.component';
import { CurtainService } from '../curtain/curtain.service';
import { HELLO_MS, LEAVE_MS, SPLASH_MIN_MS, SplashService } from './splash.service';

/** One jigsaw piece (two tabs out, two in) in a 100x100 box. */
const PIECE = 'M20 20H42a8 8 0 1 1 16 0H80V42a8 8 0 1 1 0 16V80H58a8 8 0 1 0-16 0H20V58a8 8 0 1 0 0-16Z';
const COLORS = ['#7c5cff', '#22d3ee', '#fbbf24', '#f472b6', '#34d399', '#fb7185'];

/** Pieces drifting in the background: left %, top %, size px, colour, duration s, delay s, start angle. */
const FLOATERS = [
  [6, 12, 70, 0, 9, 0, -20],
  [84, 8, 54, 1, 11, -3, 25],
  [16, 72, 58, 2, 10, -5, 10],
  [76, 70, 84, 3, 12, -2, -15],
  [44, 4, 36, 4, 8, -1, 40],
  [92, 42, 40, 5, 9, -6, -35],
  [2, 44, 44, 1, 10, -4, 60],
  [58, 86, 46, 0, 11, -7, -50],
  [30, 30, 28, 3, 7, -2, 15],
  [66, 24, 30, 2, 8, -5, -25],
].map(([x, y, s, c, d, delay, r]) => ({ x, y, s, c: COLORS[c], d, delay, r }));

/** Little pieces bursting out around the avatar when the greeting appears. */
const BURST = Array.from({ length: 12 }, (_, i) => ({ a: i * 30, c: COLORS[i % COLORS.length], d: 110 + (i % 3) * 22 }));

/**
 * The loading screen: logo, floating puzzle pieces and a 2x2 piece loader. When the
 * next screen is ready it greets the player ("Hoş geldin, …") and then opens with a
 * growing round hole onto the lobby.
 */
@Component({
  selector: 'app-splash',
  standalone: true,
  imports: [LogoComponent, AvatarComponent, TranslatePipe],
  template: `
    @if (splash.phase() !== 'off') {
      <div class="splash" [attr.data-phase]="splash.phase()" [class.enter]="splash.run() > 0" (click)="skip()">
        <div class="bg">
          @for (f of floaters; track $index) {
            <svg class="floater" viewBox="0 0 100 100" [style.left.%]="f.x" [style.top.%]="f.y" [style.width.px]="f.s"
              [style.--d.s]="f.d" [style.--delay.s]="f.delay" [style.--r.deg]="f.r">
              <path [attr.d]="piece" [attr.fill]="f.c" />
            </svg>
          }
          @for (n of sparkles; track n) {
            <i class="spark" [style.left.%]="(n * 37) % 100" [style.top.%]="(n * 61) % 100" [style.--delay.s]="-(n % 5) * 0.6"></i>
          }
        </div>

        <div class="center">
          <div class="logo"><app-logo [size]="84" /></div>

          <div class="slot">
            <div class="loading">
              <div class="pieces">
                @for (c of loaderColors; track $index) {
                  <svg viewBox="0 0 100 100" [style.--i]="$index"><path [attr.d]="piece" [attr.fill]="c" /></svg>
                }
              </div>
              <p class="text">{{ 'common.loading' | t }}</p>
              <p class="tagline">{{ 'common.tagline' | t }}</p>
            </div>

            @if (splash.phase() !== 'loading' && greeted(); as u) {
              <div class="hello">
                <div class="av">
                  @for (b of burst; track $index) {
                    <svg class="bit" viewBox="0 0 100 100" [style.--a.deg]="b.a" [style.--dist.px]="b.d"><path [attr.d]="piece" [attr.fill]="b.c" /></svg>
                  }
                  <app-avatar [emoji]="u.avatar" [frame]="u.frame" [size]="128" />
                </div>
                <h1>{{ 'welcome.back' | t: { name: u.name } }}</h1>
                <span class="lvl">{{ 'nav.level' | t }} {{ u.level }}</span>
              </div>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      @property --splash-hole {
        syntax: '<length>';
        inherits: false;
        initial-value: 0px;
      }
      .splash {
        position: fixed;
        inset: 0;
        z-index: 1001;
        overflow: hidden;
        display: grid;
        place-items: center;
        background: radial-gradient(circle at 50% 40%, #4c34b4 0%, #23186a 40%, #0b0d26 100%);
        user-select: none;
      }
      /* Opaque from the first frame (no fade), so the form never shows through; only the content pops in. */
      /* In turn: the logo glows in, then the loader, then (when signed in) the greeting. */
      .splash.enter .loading { animation: rise 0.55s cubic-bezier(0.2, 1.3, 0.4, 1) 0.55s both; }

      /* Background: drifting pieces and twinkles. */
      .bg { position: absolute; inset: 0; pointer-events: none; }
      .floater {
        position: absolute;
        opacity: 0.22;
        filter: drop-shadow(0 6px 10px rgba(0, 0, 0, 0.35));
        animation: drift var(--d) ease-in-out var(--delay) infinite alternate;
      }
      .spark {
        position: absolute;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #fff7d1;
        box-shadow: 0 0 10px 2px rgba(255, 247, 209, 0.7);
        animation: twinkle 3s ease-in-out var(--delay) infinite;
      }

      .center { position: relative; display: flex; flex-direction: column; align-items: center; gap: clamp(18px, calc(var(--vh) * 5), 48px); padding: 16px; }
      .logo { pointer-events: none; animation: bob 2.6s ease-in-out infinite; }
      .enter .logo { animation: logoIn 0.8s cubic-bezier(0.2, 1.2, 0.4, 1) both, bob 2.6s ease-in-out 0.8s infinite; }

      .slot { position: relative; display: grid; width: min(560px, calc(var(--vw) * 92)); min-height: 300px; }
      .slot > * { grid-area: 1 / 1; }

      /* Loading: four pieces snapping together, again and again. */
      .loading { display: grid; justify-items: center; align-content: center; gap: 12px; transition: opacity 0.3s, transform 0.4s; }
      [data-phase='hello'] .loading,
      [data-phase='leaving'] .loading { opacity: 0; transform: scale(0.85); }
      .pieces { position: relative; width: 120px; height: 120px; }
      .pieces svg {
        position: absolute;
        width: 74px;
        height: 74px;
        filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.3));
        animation: snap 2.2s cubic-bezier(0.3, 1.5, 0.5, 1) calc(var(--i) * 0.18s) infinite;
      }
      .pieces svg:nth-child(1) { left: 0; top: 0; --fx: -36px; --fy: -36px; }
      .pieces svg:nth-child(2) { right: 0; top: 0; --fx: 36px; --fy: -36px; transform: rotate(90deg); }
      .pieces svg:nth-child(3) { right: 0; bottom: 0; --fx: 36px; --fy: 36px; }
      .pieces svg:nth-child(4) { left: 0; bottom: 0; --fx: -36px; --fy: 36px; }
      .text { margin: 10px 0 0; font-size: 30px; font-weight: 900; color: #fff7d1; -webkit-text-stroke: 4px #3b1d6e; paint-order: stroke fill; animation: breathe 1.4s ease-in-out infinite; }
      .tagline { margin: 0; color: #c7d2fe; letter-spacing: 3px; text-transform: uppercase; font-size: 15px; font-weight: 700; opacity: 0.8; }

      /* Greeting. */
      .hello { display: grid; justify-items: center; align-content: center; gap: 10px; text-align: center; }
      .av { position: relative; display: grid; place-items: center; animation: pop 0.6s cubic-bezier(0.2, 1.6, 0.4, 1) 0.15s both; }
      .bit {
        position: absolute;
        left: calc(50% - 13px);
        top: calc(50% - 13px);
        width: 26px;
        height: 26px;
        opacity: 0;
        animation: burst 0.9s cubic-bezier(0.2, 0.8, 0.3, 1) 0.25s both;
      }
      .hello h1 {
        margin: 10px 0 0;
        font-size: clamp(30px, calc(var(--vw) * 5), 50px);
        font-weight: 900;
        color: #fff7d1;
        -webkit-text-stroke: 6px #3b1d6e;
        paint-order: stroke fill;
        text-shadow: 0 6px 0 rgba(0, 0, 0, 0.35);
        animation: rise 0.55s cubic-bezier(0.2, 1.4, 0.4, 1) 0.5s both;
      }
      .lvl {
        padding: 4px 14px;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.12);
        border: 2px solid rgba(255, 255, 255, 0.18);
        font-size: 16px;
        font-weight: 800;
        color: #c4b5fd;
        animation: rise 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) 0.8s both;
      }

      /* Leaving: a round hole grows from the middle and the content zooms through it. */
      [data-phase='leaving'] {
        pointer-events: none;
        -webkit-mask: radial-gradient(circle at 50% 50%, transparent var(--splash-hole), #000 calc(var(--splash-hole) + 1px));
        mask: radial-gradient(circle at 50% 50%, transparent var(--splash-hole), #000 calc(var(--splash-hole) + 1px));
        animation: iris 1100ms cubic-bezier(0.65, 0, 0.35, 1) forwards;
      }
      [data-phase='leaving'] .center { animation: zoomOut 1100ms cubic-bezier(0.6, 0, 0.4, 1) forwards; }
      /* Phones: a plain fade. A full-screen animated mask is what Android's WebView handles worst. */
      :host-context(html.touch) [data-phase='leaving'] { -webkit-mask: none; mask: none; animation: fadeAway 600ms ease forwards; }
      @keyframes fadeAway { to { opacity: 0; } }

      @keyframes fadeIn { from { opacity: 0; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } }
      @keyframes logoIn { from { opacity: 0; transform: scale(0.85); } }
      @keyframes rise { from { opacity: 0; transform: translateY(16px) scale(0.9); } }
      @keyframes bob { 50% { translate: 0 -8px; } }
      @keyframes breathe { 50% { opacity: 0.55; } }
      @keyframes drift {
        from { transform: translate(0, 0) rotate(var(--r)); }
        to { transform: translate(14px, -26px) rotate(calc(var(--r) + 40deg)); }
      }
      @keyframes twinkle { 0%, 100% { opacity: 0; transform: scale(0.4); } 50% { opacity: 0.9; transform: scale(1); } }
      @keyframes snap {
        0% { opacity: 0; translate: var(--fx) var(--fy); scale: 0.4; }
        22%, 70% { opacity: 1; translate: 0 0; scale: 1; }
        85%, 100% { opacity: 0; translate: 0 0; scale: 0.8; }
      }
      @keyframes burst {
        0% { opacity: 1; transform: rotate(var(--a)) translateY(0) scale(0.3); }
        70% { opacity: 1; }
        100% { opacity: 0; transform: rotate(var(--a)) translateY(calc(var(--dist) * -1)) rotate(180deg) scale(1); }
      }
      @keyframes iris { to { --splash-hole: calc(var(--vmax) * 150); } }
      @keyframes zoomOut { to { opacity: 0; transform: scale(1.35); } }

      @media (prefers-reduced-motion: reduce) {
        .floater, .spark, .logo, .pieces svg, .text { animation: none !important; }
      }
    `,
  ],
})
export class SplashComponent {
  readonly splash = inject(SplashService);
  private auth = inject(AuthService);
  private curtain = inject(CurtainService);
  private sound = inject(SoundService);

  readonly piece = PIECE;
  readonly floaters = FLOATERS;
  readonly burst = BURST;
  readonly sparkles = Array.from({ length: 14 }, (_, i) => i + 1);
  readonly loaderColors = COLORS.slice(0, 4);

  /** Which start() the last finished navigation belongs to. */
  private navRun = signal(-1);
  /** The player being greeted (kept as a snapshot so the text doesn't change mid-animation). */
  readonly greeted = signal<{ name: string; avatar: string; frame: string | null; level: number } | null>(null);
  private timers: ReturnType<typeof setTimeout>[] = [];
  private readyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    const router = inject(Router);
    router.events.subscribe((e) => {
      if (e instanceof NavigationEnd || e instanceof NavigationError) this.navRun.set(this.splash.run());
      // A cancelled navigation (e.g. redirect to the sign-in page) is followed by another one.
      if (e instanceof NavigationCancel) {
        setTimeout(() => {
          if (!router.getCurrentNavigation()) this.navRun.set(this.splash.run());
        }, 50);
      }
    });

    // Ready when the new screen has rendered (and the start-up curtain is out of the way).
    effect(() => {
      const run = this.splash.run();
      const ready = this.splash.phase() === 'loading' && this.navRun() === run && this.curtain.state() === 'idle';
      untracked(() => {
        clearTimeout(this.readyTimer);
        if (!ready) return;
        const wait = Math.max(0, SPLASH_MIN_MS - (performance.now() - this.splash.shownAt));
        this.readyTimer = setTimeout(() => run === this.splash.run() && this.splash.phase() === 'loading' && this.finish(), wait + 150);
      });
    });
  }

  /** Greet a player who just signed in (once per tab session), then open. */
  private finish(): void {
    const u = this.auth.user();
    if (u && this.auth.welcome() && u.onboarded !== false) {
      this.auth.welcome.set(false);
      sessionStorage.setItem('pa.welcomed', '1');
      this.greeted.set({ name: u.username, avatar: u.avatar, frame: u.frame?.value ?? null, level: u.level });
      this.splash.setPhase('hello');
      this.sound.join();
      this.later(() => this.leave(), HELLO_MS);
    } else this.leave();
  }

  private leave(): void {
    this.clear();
    this.splash.setPhase('leaving');
    this.sound.swoosh();
    this.later(() => this.splash.setPhase('off'), LEAVE_MS);
  }

  /** A click on the greeting skips straight to the lobby. */
  skip(): void {
    if (this.splash.phase() === 'hello') this.leave();
  }

  private later(fn: () => void, ms: number): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private clear(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }
}
