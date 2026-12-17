import { ChangeDetectionStrategy, Component, Input, ViewEncapsulation, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FACE_CSS, faceSvg } from './faces';
import { FaceArt, faceArt } from './art';
import { AutoSizesDirective } from '../auto-sizes.directive';

/** Trusted markup per avatar value (our own static SVG strings only). */
const cache = new Map<string, SafeHtml | null>();

/**
 * Drawn avatars/emotes: the picture moves as a whole (each kind its own idle motion) and
 * a band of light sweeps across it every few seconds, cut to the picture's shape.
 */
const ART_CSS = `
.pa-art { position: relative; display: inline-block; width: 1.2em; height: 1.2em; vertical-align: -0.22em; line-height: 0; transform-origin: 50% 80%; }
.pa-art.fill { width: 100%; height: 100%; vertical-align: top; }
.pa-art img { display: block; width: 100%; height: 100%; object-fit: contain; user-select: none; pointer-events: none; -webkit-user-drag: none; }
.pa-art.round, .pa-art.round img { border-radius: 50%; }
.pa-art:not(.round) img { filter: drop-shadow(0 0.04em 0.06em rgba(0, 0, 0, 0.35)); }
.pa-art::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(110deg, transparent 38%, rgba(255, 255, 255, 0.6) 50%, transparent 62%) no-repeat;
  background-size: 260% 100%;
  background-position: 160% 0;
  -webkit-mask: var(--m) center / contain no-repeat;
  mask: var(--m) center / contain no-repeat;
  animation: pa-shine 4.2s ease-in-out infinite;
  animation-delay: inherit;
}
.pa-art.round::after { border-radius: 50%; -webkit-mask: none; mask: none; }
.pa-art:hover { animation-duration: 0.6s !important; }
@keyframes pa-shine { 0%, 62% { background-position: 160% 0; } 88%, 100% { background-position: -60% 0; } }
/* Phones: the masked shine moves a background, which the GPU cannot do; with a dozen portraits on
   screen (market) it cost a lot of frames, so touch screens go without it. */
@media (pointer: coarse) { .pa-art::after { animation: none; display: none; } }

.pa-art.a-breathe { animation: pa-breathe 2.8s ease-in-out infinite; }
.pa-art.a-float { animation: pa-float 2.6s ease-in-out infinite; }
.pa-art.a-laugh { animation: pa-laugh 0.9s ease-in-out infinite; }
.pa-art.a-sob { animation: pa-sob 1.1s ease-in-out infinite; }
.pa-art.a-shake { transform-origin: 50% 50%; animation: pa-shake 0.45s ease-in-out infinite; }
.pa-art.a-wave { animation: pa-wave 1.4s ease-in-out infinite; }
.pa-art.a-sleep { animation: pa-sleep 3.2s ease-in-out infinite; }
.pa-art.a-bounce { transform-origin: 50% 100%; animation: pa-bounce 1s ease-in-out infinite; }
.pa-art.a-tilt { animation: pa-tilt 1.8s ease-in-out infinite; }
.pa-art.a-flicker { transform-origin: 50% 100%; animation: pa-flicker 0.42s ease-in-out infinite alternate; }
.pa-art.a-pop { transform-origin: 20% 90%; animation: pa-pop 1.2s ease-in-out infinite; }
.pa-art.a-beat { transform-origin: 50% 50%; animation: pa-beat 1.1s ease-in-out infinite; }
.pa-art.a-rocket { transform-origin: 50% 50%; animation: pa-rocket 0.9s ease-in-out infinite alternate; }
/* Portrait collection: legendary ones glow, fiery ones flicker, cosmic/neon ones shimmer, cute ones hop. */
.pa-art.a-glow { transform-origin: 50% 60%; animation: pa-breathe 3s ease-in-out infinite, pa-glow 2.4s ease-in-out infinite; }
.pa-art.a-flame { transform-origin: 50% 90%; animation: pa-flame 1.6s ease-in-out infinite, pa-fireglow 0.9s ease-in-out infinite alternate; }
.pa-art.a-cosmic { animation: pa-float 3.4s ease-in-out infinite, pa-cosmic 3s ease-in-out infinite; }
.pa-art.a-neon { animation: pa-breathe 2.6s ease-in-out infinite, pa-neon 2.2s steps(1, end) infinite; }
.pa-art.a-wobble { transform-origin: 50% 100%; animation: pa-wobble 1.8s ease-in-out infinite; }
.pa-art.a-hop { transform-origin: 50% 100%; animation: pa-hop 2.4s ease-in-out infinite; }
.pa-art.a-sway { transform-origin: 50% 100%; animation: pa-sway 3.2s ease-in-out infinite; }
.pa-art.a-dizzy { animation: pa-dizzy 2.2s ease-in-out infinite; }

@keyframes pa-breathe { 0%, 100% { transform: scale(1) rotate(0); } 50% { transform: scale(1.045) rotate(-2deg); } }
@keyframes pa-float { 0%, 100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-7%) rotate(3deg); } }
@keyframes pa-laugh { 0%, 100% { transform: rotate(-9deg) scale(1); } 50% { transform: rotate(9deg) scale(1.06, 0.95); } }
@keyframes pa-sob { 0%, 100% { transform: scale(1, 1); } 30% { transform: scale(1.05, 0.93); } 60% { transform: scale(0.97, 1.04) translateY(-3%); } }
@keyframes pa-shake { 0%, 100% { transform: translateX(0) rotate(0); } 25% { transform: translateX(-5%) rotate(-4deg); } 75% { transform: translateX(5%) rotate(4deg); } }
@keyframes pa-wave { 0%, 100% { transform: rotate(-7deg); } 50% { transform: rotate(7deg) translateY(-3%); } }
@keyframes pa-sleep { 0%, 100% { transform: scale(1) rotate(0); } 50% { transform: scale(1.06) rotate(5deg); } }
@keyframes pa-bounce { 0%, 100% { transform: translateY(0) scale(1.06, 0.94); } 45% { transform: translateY(-14%) scale(0.96, 1.05); } }
@keyframes pa-tilt { 0%, 100% { transform: rotate(-11deg); } 50% { transform: rotate(11deg) translateY(-3%); } }
@keyframes pa-flicker { from { transform: scale(0.95, 0.94) rotate(-2deg); filter: brightness(1); } to { transform: scale(1.04, 1.1) rotate(2deg); filter: brightness(1.15); } }
@keyframes pa-pop { 0%, 100% { transform: scale(0.94) rotate(-4deg); } 40% { transform: scale(1.1) rotate(6deg); } 60% { transform: scale(1.02) rotate(2deg); } }
@keyframes pa-beat { 0%, 45%, 100% { transform: scale(1); } 15% { transform: scale(1.16); } 28% { transform: scale(0.96); } 36% { transform: scale(1.08); } }
@keyframes pa-rocket { from { transform: translate(-3%, 4%) rotate(-2deg); } to { transform: translate(4%, -6%) rotate(2deg); } }
@keyframes pa-glow { 0%, 100% { filter: drop-shadow(0 0 0.04em rgba(253, 224, 71, 0.35)); } 50% { filter: drop-shadow(0 0 0.14em rgba(253, 224, 71, 0.95)) brightness(1.08); } }
@keyframes pa-flame { 0%, 100% { transform: scale(1, 1) rotate(-1deg); } 30% { transform: scale(1.03, 1.05) rotate(1.5deg); } 60% { transform: scale(0.98, 1.01) rotate(-0.5deg); } }
@keyframes pa-fireglow { from { filter: drop-shadow(0 0 0.05em rgba(251, 146, 60, 0.5)) brightness(1); } to { filter: drop-shadow(0 0 0.16em rgba(249, 115, 22, 0.95)) brightness(1.12); } }
@keyframes pa-cosmic { 0%, 100% { filter: drop-shadow(0 0 0.05em rgba(167, 139, 250, 0.5)) hue-rotate(0deg); } 50% { filter: drop-shadow(0 0 0.15em rgba(192, 132, 252, 0.95)) hue-rotate(18deg) brightness(1.1); } }
@keyframes pa-neon { 0%, 100% { filter: drop-shadow(0 0 0.08em rgba(34, 211, 238, 0.8)) brightness(1.05); } 46% { filter: drop-shadow(0 0 0.03em rgba(34, 211, 238, 0.3)) brightness(0.92); } 50% { filter: drop-shadow(0 0 0.14em rgba(34, 211, 238, 1)) brightness(1.15); } }
@keyframes pa-wobble { 0%, 100% { transform: scale(1, 1); } 20% { transform: scale(1.07, 0.93); } 40% { transform: scale(0.95, 1.06); } 60% { transform: scale(1.03, 0.97); } 80% { transform: scale(0.99, 1.01); } }
@keyframes pa-hop { 0%, 55%, 100% { transform: translateY(0) scale(1, 1); } 62% { transform: translateY(0) scale(1.06, 0.94); } 74% { transform: translateY(-10%) scale(0.97, 1.04); } 86% { transform: translateY(0) scale(1.04, 0.96); } 93% { transform: translateY(-3%) scale(1); } }
@keyframes pa-dizzy { 0%, 100% { transform: rotate(0) translate(0, 0); } 25% { transform: rotate(-9deg) translate(-3%, 1%); } 50% { transform: rotate(0) translate(0, -2%); } 75% { transform: rotate(9deg) translate(3%, 1%); } }
@keyframes pa-sway { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
@media (prefers-reduced-motion: reduce) { .pa-art, .pa-art::after { animation: none !important; } }
`;

/**
 * Shows an avatar or emote value: drawn artwork (src/assets/art), an animated
 * PuzzleArena character ("svg:<id>") or an emoji.
 * Sized by font-size like the emoji it replaces; `fill` makes it fill its box instead.
 */
@Component({
  selector: 'app-face',
  standalone: true,
  imports: [AutoSizesDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The SVG is injected as HTML, so its animation classes need global (pa-/f- prefixed) styles.
  encapsulation: ViewEncapsulation.None,
  template: `@if (art) {<span [class]="artClass" [style.--m]="artMask" [style.animation-delay.s]="delay"><img [src]="art.src" [attr.srcset]="art.srcset" sizes="96px" autoSizes loading="lazy" decoding="async" alt="" draggable="false" /></span>} @else if (html) {<span class="pa-face" [class.fill]="fill" [innerHTML]="html"></span>} @else {<span class="pa-emoji" [style.animation-delay.s]="delay">{{ value || '😎' }}</span>}`,
  styles: [FACE_CSS, ART_CSS],
})
export class FaceComponent {
  private sanitizer = inject(DomSanitizer);
  html: SafeHtml | null = null;
  art: FaceArt | null = null;
  private current?: string | null;
  private _fill = false;

  @Input() set fill(v: boolean) {
    this._fill = v;
  }
  get fill(): boolean {
    return this._fill;
  }
  /** Emoji avatars wobble too, each a little out of step with the others. */
  delay = 0;

  get artClass(): string {
    return `pa-art a-${this.art!.anim}` + (this.art!.round ? ' round' : '') + (this._fill ? ' fill' : '');
  }
  get artMask(): string {
    return `url(${this.art!.src})`;
  }

  @Input() set value(v: string | null | undefined) {
    this.current = v;
    const key = v ?? '';
    this.art = faceArt(v);
    if (!this.art && !cache.has(key)) {
      const svg = faceSvg(v);
      // Safe: the markup comes from faces.ts (no user input reaches it, only an id lookup).
      cache.set(key, svg ? this.sanitizer.bypassSecurityTrustHtml(svg) : null);
    }
    this.html = this.art ? null : (cache.get(key) ?? null);
    this.delay = -((key.codePointAt(0) ?? 0) % 23) / 10;
  }
  get value(): string | null | undefined {
    return this.current;
  }
}
