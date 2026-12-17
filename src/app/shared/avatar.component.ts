import { Component, Input } from '@angular/core';
import { FaceComponent } from './faces/face.component';
import { FrameArt, faceArt, frameArt } from './faces/art';
import { AutoSizesDirective } from './auto-sizes.directive';

/** Animated frames: a frame value "fx:<id>" (market items); anything else is a CSS background. */
export const FRAME_FX_PREFIX = 'fx:';

/** Shown when a player has no avatar yet. */
export const DEFAULT_AVATAR = 'svg:cat';

/** Emoji avatars were retired: old values (match history, chat lines) map to these. Same table as the server's. */
const EMOJI_AVATAR: Record<string, string> = {
  '😎': 'art:coolfrog', '🦊': 'svg:fox', '🐱': 'svg:cat', '🐼': 'svg:panda', '🦉': 'art:meerkat', '🐯': 'art:snackraccoon',
  '🐺': 'art:polarbear', '🐸': 'svg:frog', '🦄': 'art:cloudy', '🐙': 'art:chefhog', '🤖': 'art:hamster', '👾': 'art:koala',
  '🐬': 'art:puppy', '🦅': 'art:bunny',
};

/**
 * Avatar (emoji or animated face) with an optional cosmetic frame.
 * Static frames are a CSS gradient ring. Animated frames ("fx:fire", "fx:gold" …) are
 * drawn with layered pseudo-elements: a spinning ring, glow and effects around it.
 */
@Component({
  selector: 'app-avatar',
  standalone: true,
  imports: [AutoSizesDirective, FaceComponent],
  template: `
    @if (art(); as fa) {
      <span class="ring framed artf" [style.--size.px]="size" [style.--hole]="fa.hole">
        <span class="face"><app-face [value]="emoji" [fill]="isFill()" /></span>
        <span class="fwrap" [class]="'fwrap fa-' + fa.anim" [style.--m]="'url(' + fa.src + ')'"><img [src]="fa.src" [attr.srcset]="fa.srcset" sizes="96px" autoSizes loading="lazy" decoding="async" alt="" draggable="false" /></span>
      </span>
    } @else {
    <span
      class="ring"
      [class]="fxClass()"
      [style.background]="fx() ? null : frame || null"
      [style.--size.px]="size"
    >
      @if (fx() === 'fire') {
        @for (a of flames; track a) {
          <i class="flame" [style.--a.deg]="a" [style.animation-delay.s]="-((a + 200) % 7) / 10"></i>
        }
      }
      @if (fx() === 'ice' || fx() === 'galaxy' || fx() === 'gold') {
        <i class="spark s1"></i><i class="spark s2"></i><i class="spark s3"></i><i class="spark s4"></i>
      }
      @if (fx() === 'electric') {
        <i class="bolt b1"></i><i class="bolt b2"></i><i class="bolt b3"></i>
      }
      @if (fx() === 'toxic') {
        <i class="bubble u1"></i><i class="bubble u2"></i><i class="bubble u3"></i><i class="bubble u4"></i>
      }
      <span class="face"><app-face [value]="emoji" [fill]="isFill()" /></span>
    </span>
    }
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .ring {
        --size: 40px;
        position: relative;
        width: var(--size);
        height: var(--size);
        border-radius: 50%;
        display: grid;
        place-items: center;
        background: rgba(255, 255, 255, 0.08);
        flex: none;
      }
      .ring.framed { padding: calc(var(--size) * 0.07); box-shadow: 0 0 calc(var(--size) * 0.3) rgba(255, 255, 255, 0.15); }
      .face {
        position: relative;
        z-index: 2;
        width: 100%;
        height: 100%;
        border-radius: 50%;
        display: grid;
        place-items: center;
        background: #141a3a;
        font-size: calc(var(--size) * 0.55);
        line-height: 1;
      }
      .ring:not(.framed) .face { background: transparent; }
      .face .pa-face.fill { width: 92%; height: 92%; }
      /* the face fills its circle: give app-face a real box so drawn portraits size to it */
      .face app-face { display: grid; place-items: center; width: 100%; height: 100%; }

      /* ---------- drawn frames (src/assets/art/frames) ----------
         The face sits IN FRONT of the frame, in a clean round window with a thin rim, so
         decorations that reach inward (tentacles, dragon heads…) never cover it; the frame's
         outer parts still show around it. The face is clipped to its circle, so an animated
         avatar never pokes into the frame. */
      .artf { background: none; padding: 0; box-shadow: none; overflow: visible; }
      .artf .face {
        /* the frame picture is 1.3x the box; the face covers the ring's inner edge a little */
        z-index: 4;
        width: calc(var(--size) * 1.3 * var(--hole) * 1.04);
        height: calc(var(--size) * 1.3 * var(--hole) * 1.04);
        font-size: calc(var(--size) * 1.3 * var(--hole) * 0.62);
        overflow: hidden;
        isolation: isolate;
        box-shadow:
          0 0 0 max(1.5px, calc(var(--size) * 0.018)) #0b1020,
          0 0 0 max(2.5px, calc(var(--size) * 0.03)) rgba(255, 255, 255, 0.32),
          0 calc(var(--size) * 0.03) calc(var(--size) * 0.09) rgba(0, 0, 0, 0.55);
      }
      .fwrap { position: absolute; z-index: 3; left: -15%; top: -15%; width: 130%; height: 130%; pointer-events: none; }
      .fwrap img { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none; }
      .fwrap::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(115deg, transparent 40%, rgba(255, 255, 255, 0.75) 50%, transparent 60%) no-repeat;
        background-size: 260% 100%;
        background-position: 160% 0;
        -webkit-mask: var(--m) center / contain no-repeat;
        mask: var(--m) center / contain no-repeat;
        animation: fa-sweep 3.6s ease-in-out infinite;
      }
      .fa-blaze { animation: fa-blaze 0.5s ease-in-out infinite alternate; }
      .fa-zap { animation: fa-zap 1.3s steps(1) infinite; }
      .fa-spin img { animation: spin 7s linear infinite; }
      .fa-spin::after { display: none; }
      .fa-sway { animation: fa-sway 3.4s ease-in-out infinite; }
      .fa-shine { animation: fa-glow-gold 2.4s ease-in-out infinite; }
      .fa-neon { animation: fa-neon 1.8s ease-in-out infinite; }
      .fa-glow { animation: fa-glow 2.6s ease-in-out infinite; }
      .fa-spinslow { animation: fa-glow 3.2s ease-in-out infinite; }
      .fa-spinslow img { animation: spin 26s linear infinite; }
      .fa-spinslow::after { display: none; }
      @keyframes fa-sweep { 0%, 55% { background-position: 160% 0; } 85%, 100% { background-position: -60% 0; } }
      /* Phones: the masked frame shine moves a background (not GPU-able): touch screens skip it. */
      @media (pointer: coarse) { .fwrap::after { animation: none; display: none; } }
      @keyframes fa-blaze {
        from { transform: scale(0.99); filter: brightness(1) drop-shadow(0 0 2px rgba(249, 115, 22, 0.4)); }
        to { transform: scale(1.035); filter: brightness(1.25) drop-shadow(0 0 8px rgba(249, 115, 22, 0.8)); }
      }
      @keyframes fa-zap {
        0%, 100% { filter: brightness(1); transform: translate(0, 0); }
        10% { filter: brightness(1.7) drop-shadow(0 0 8px #93c5fd); transform: translate(1px, -1px); }
        14% { filter: brightness(1); transform: translate(0, 0); }
        18% { filter: brightness(1.5) drop-shadow(0 0 6px #93c5fd); transform: translate(-1px, 1px); }
        22% { filter: brightness(1); transform: translate(0, 0); }
        60% { filter: brightness(1.3) drop-shadow(0 0 5px #93c5fd); }
        64% { filter: brightness(1); }
      }
      @keyframes fa-sway { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
      @keyframes fa-glow-gold { 0%, 100% { filter: drop-shadow(0 0 2px rgba(251, 191, 36, 0.3)); } 50% { filter: brightness(1.15) drop-shadow(0 0 9px rgba(251, 191, 36, 0.85)); } }
      @keyframes fa-neon { 0%, 100% { filter: drop-shadow(0 0 3px rgba(236, 72, 153, 0.5)); } 50% { filter: brightness(1.25) drop-shadow(0 0 10px rgba(34, 211, 238, 0.9)); } }
      @keyframes fa-glow { 0%, 100% { filter: drop-shadow(0 0 2px rgba(186, 230, 253, 0.4)); } 50% { filter: brightness(1.18) drop-shadow(0 0 10px rgba(186, 230, 253, 0.95)); } }

      /* ---------- animated frames: shared layers ---------- */
      .fx { isolation: isolate; background: none; padding: calc(var(--size) * 0.08); }
      .fx::before {
        /* the ring itself, spinning */
        content: '';
        position: absolute;
        inset: 0;
        z-index: 0;
        border-radius: 50%;
        background: var(--ring);
        animation: spin var(--spin, 3s) linear infinite;
      }
      .fx::after {
        /* soft glow around it */
        content: '';
        position: absolute;
        inset: -6%;
        z-index: -1;
        border-radius: 50%;
        background: var(--glow);
        filter: blur(calc(var(--size) * 0.08));
        animation: pulse var(--pulse, 1.6s) ease-in-out infinite;
      }
      i { position: absolute; z-index: 1; display: block; pointer-events: none; }

      /* FIRE: orange ring + flames licking up around it */
      .fx-fire { --ring: conic-gradient(#fde047, #f97316, #dc2626, #f97316, #fde047, #ea580c, #fde047); --glow: radial-gradient(circle, rgba(249, 115, 22, 0.9), transparent 70%); --spin: 2.2s; --pulse: 0.5s; }
      /* Flames stand on the ring and point away from the centre (more of them on top). */
      .flame {
        --r: calc(var(--size) * -0.4);
        left: 50%;
        top: 50%;
        width: 24%;
        height: 34%;
        margin-left: -12%;
        margin-top: -34%;
        border-radius: 50% 50% 45% 45% / 65% 65% 35% 35%;
        background: radial-gradient(ellipse at 50% 90%, #fef9c3 0%, #fde047 22%, #fb923c 48%, rgba(220, 38, 38, 0.9) 68%, transparent 74%);
        transform-origin: 50% 100%;
        filter: blur(0.5px) drop-shadow(0 0 4px rgba(249, 115, 22, 0.8));
        animation: lick 0.5s ease-in-out infinite alternate;
      }
      /* GOLD: shining gold ring with a sweep of light */
      .fx-gold { --ring: conic-gradient(#fef3c7, #fbbf24, #b45309, #fde68a, #f59e0b, #fffbeb, #d97706, #fef3c7); --glow: radial-gradient(circle, rgba(251, 191, 36, 0.75), transparent 70%); --spin: 4s; --pulse: 2s; }

      /* RAINBOW: fast spinning colours */
      .fx-rainbow { --ring: conic-gradient(#f43f5e, #f59e0b, #eab308, #22c55e, #06b6d4, #6366f1, #d946ef, #f43f5e); --glow: conic-gradient(rgba(244, 63, 94, 0.6), rgba(34, 197, 94, 0.6), rgba(99, 102, 241, 0.6), rgba(244, 63, 94, 0.6)); --spin: 1.6s; --pulse: 1.2s; }

      /* ICE: icy ring with twinkling crystals */
      .fx-ice { --ring: conic-gradient(#e0f2fe, #67e8f9, #ffffff, #38bdf8, #e0f2fe, #a5f3fc, #e0f2fe); --glow: radial-gradient(circle, rgba(103, 232, 249, 0.8), transparent 70%); --spin: 5s; --pulse: 2.2s; }

      /* GALAXY: deep purple with stars */
      .fx-galaxy { --ring: conic-gradient(#1e1b4b, #7c3aed, #c026d3, #312e81, #4f46e5, #1e1b4b); --glow: radial-gradient(circle, rgba(168, 85, 247, 0.8), transparent 70%); --spin: 6s; --pulse: 2.6s; }

      /* ELECTRIC: blue-violet with flickering bolts */
      .fx-electric { --ring: conic-gradient(#a5b4fc, #4f46e5, #22d3ee, #312e81, #818cf8, #a5b4fc); --glow: radial-gradient(circle, rgba(129, 140, 248, 0.9), transparent 70%); --spin: 1.2s; --pulse: 0.25s; }
      .bolt {
        width: 18%;
        height: 30%;
        background: #e0e7ff;
        clip-path: polygon(40% 0, 100% 0, 60% 42%, 95% 42%, 20% 100%, 42% 55%, 5% 55%);
        filter: drop-shadow(0 0 4px #818cf8);
        animation: flicker 1.1s steps(1) infinite;
      }
      .b1 { top: -14%; left: 40%; }
      .b2 { top: 50%; left: -12%; transform: rotate(-90deg); animation-delay: -0.4s; }
      .b3 { top: 50%; right: -12%; transform: rotate(90deg); animation-delay: -0.75s; }

      /* TOXIC: green ring with rising bubbles */
      .fx-toxic { --ring: conic-gradient(#bef264, #22c55e, #14532d, #84cc16, #4ade80, #bef264); --glow: radial-gradient(circle, rgba(132, 204, 22, 0.8), transparent 70%); --spin: 3s; --pulse: 1.4s; }
      .bubble {
        bottom: 2%;
        width: 14%;
        height: 14%;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 35%, #ecfccb, #84cc16 60%, transparent 70%);
        animation: rise 2s ease-in infinite;
      }
      .u1 { left: 4%; } .u2 { left: 22%; animation-delay: -0.6s; } .u3 { right: 22%; animation-delay: -1.1s; } .u4 { right: 4%; animation-delay: -1.5s; }

      /* sparks (ice, galaxy, gold) */
      .spark {
        width: 18%;
        height: 18%;
        background: #fff;
        clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
        filter: drop-shadow(0 0 3px #fff);
        animation: twinkle 1.6s ease-in-out infinite;
      }
      .s1 { top: -8%; right: 6%; } .s2 { bottom: -6%; left: 4%; animation-delay: -0.5s; } .s3 { top: 30%; left: -10%; animation-delay: -0.9s; width: 12%; height: 12%; } .s4 { bottom: 22%; right: -10%; animation-delay: -1.2s; width: 12%; height: 12%; }
      .fx-gold .spark { background: #fef3c7; filter: drop-shadow(0 0 3px #fbbf24); }
      .fx-galaxy .spark { background: #f5d0fe; }

      @keyframes spin { to { transform: rotate(360deg); } }
      @keyframes pulse { 0%, 100% { opacity: 0.55; transform: scale(0.97); } 50% { opacity: 1; transform: scale(1.08); } }
      @keyframes lick {
        from { transform: rotate(var(--a)) translateY(var(--r)) scale(0.8, 0.65); opacity: 0.75; }
        to { transform: rotate(var(--a)) translateY(var(--r)) scale(1.05, 1.2); opacity: 1; }
      }
      @keyframes twinkle { 0%, 100% { opacity: 0.1; scale: 0.4; } 50% { opacity: 1; scale: 1.1; } }
      @keyframes flicker { 0%, 62%, 100% { opacity: 0; } 64%, 70% { opacity: 1; } 72% { opacity: 0.2; } 74%, 78% { opacity: 1; } }
      @keyframes rise { 0% { transform: translateY(0) scale(0.5); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(calc(var(--size) * -0.9)) scale(1.1); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .fx::before, .fx::after, i, .fwrap, .fwrap img, .fwrap::after { animation: none !important; } }
      /* Whole-picture motion (frame bobbing, swaying, pulsing, light sweeps; portraits bouncing)
         looked cheap: frames and drawn portraits stand still. Real motion has to come from the
         picture's own parts (flames, gears, blinking eyes), not from moving the whole image. */
      .fwrap, .fwrap img { animation: none !important; filter: none !important; }
      .fwrap::after { display: none; }
      .face ::ng-deep .pa-art { animation: none !important; }
    `,
  ],
})
export class AvatarComponent {
  /** Avatar value. Old emoji avatars (from before drawn avatars) show their drawn replacement. */
  @Input() set emoji(v: string | null | undefined) {
    this.face = v && !/^(svg|art|img|imgs):/.test(v) ? (EMOJI_AVATAR[v] ?? DEFAULT_AVATAR) : (v ?? DEFAULT_AVATAR);
  }
  get emoji(): string {
    return this.face;
  }
  private face = DEFAULT_AVATAR;
  @Input() frame: string | null | undefined = null;
  @Input() size = 40;

  /** Angles of the flames around the fire frame (0 = straight up). */
  readonly flames = [-150, -110, -75, -40, -12, 12, 40, 75, 110, 150];

  /** Animated characters and drawn portraits fill the face circle; emoji are sized as text. */
  isFill(): boolean {
    return !!this.emoji?.startsWith('svg:') || !!faceArt(this.emoji)?.round;
  }

  /** A drawn frame picture for this frame value, if there is one. */
  art(): FrameArt | null {
    return frameArt(this.frame);
  }

  /** Id of an animated frame ("fire", "gold" …), or null for a plain one. */
  fx(): string | null {
    return this.frame?.startsWith(FRAME_FX_PREFIX) && !this.art() ? this.frame.slice(FRAME_FX_PREFIX.length) : null;
  }

  fxClass(): string {
    const fx = this.fx();
    return 'ring' + (this.frame ? ' framed' : '') + (fx ? ` fx fx-${fx}` : '');
  }
}
