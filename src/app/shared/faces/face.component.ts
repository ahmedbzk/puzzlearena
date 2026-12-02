import { ChangeDetectionStrategy, Component, Input, ViewEncapsulation, inject } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FACE_CSS, faceSvg } from './faces';

/** Trusted markup per avatar value (our own static SVG strings only). */
const cache = new Map<string, SafeHtml | null>();

/**
 * Shows an avatar value: an animated PuzzleArena character ("svg:<id>") or an emoji.
 * Sized by font-size like the emoji it replaces; `fill` makes it fill its box instead.
 */
@Component({
  selector: 'app-face',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The SVG is injected as HTML, so its animation classes need global (pa-/f- prefixed) styles.
  encapsulation: ViewEncapsulation.None,
  template: `@if (html) {<span class="pa-face" [class.fill]="fill" [innerHTML]="html"></span>} @else {<span class="pa-emoji" [style.animation-delay.s]="delay">{{ value || '😎' }}</span>}`,
  styles: [FACE_CSS],
})
export class FaceComponent {
  private sanitizer = inject(DomSanitizer);
  html: SafeHtml | null = null;
  private current?: string | null;

  @Input() fill = false;
  /** Emoji avatars wobble too, each a little out of step with the others. */
  delay = 0;

  @Input() set value(v: string | null | undefined) {
    this.current = v;
    const key = v ?? '';
    if (!cache.has(key)) {
      const svg = faceSvg(v);
      // Safe: the markup comes from faces.ts (no user input reaches it, only an id lookup).
      cache.set(key, svg ? this.sanitizer.bypassSecurityTrustHtml(svg) : null);
    }
    this.html = cache.get(key) ?? null;
    this.delay = -((key.codePointAt(0) ?? 0) % 23) / 10;
  }
  get value(): string | null | undefined {
    return this.current;
  }
}
