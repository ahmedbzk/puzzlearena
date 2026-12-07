import { iconOverrides } from '../core/live/live.service';
import { Component, Input, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AutoSizesDirective } from './auto-sizes.directive';

/**
 * The PuzzleArena logo (drawn art with the jigsaw, sudoku and memory pictures; a brand name,
 * so it stays the same in every language).
 * `size` is the old text size; the artwork is drawn about 2.2x that tall.
 */
@Component({
  selector: 'app-logo',
  standalone: true,
  imports: [AutoSizesDirective, RouterLink],
  template: `
    <a class="logo" routerLink="/" [style.--s.px]="size" title="PuzzleArena">
      <img
        [src]="override() || 'assets/brand/logo-500.webp'"
        [attr.srcset]="override() ? null : 'assets/brand/logo-250.webp 250w, assets/brand/logo-500.webp 500w, assets/brand/logo-1000.webp 1000w'"
        sizes="250px"
        autoSizes
        alt="PuzzleArena"
        draggable="false"
      />
    </a>
  `,
  styles: [
    `
      .logo {
        --s: 28px;
        display: inline-block;
        text-decoration: none;
        user-select: none;
        line-height: 0;
      }
      img {
        display: block;
        height: calc(var(--s) * 2.2);
        aspect-ratio: 2490 / 1380;
        width: auto;
        filter: drop-shadow(0 5px 10px rgba(0, 0, 0, 0.4));
        transition: transform 0.2s ease;
        animation: bob 4s ease-in-out infinite;
      }
      .logo:hover img { transform: scale(1.04) rotate(-1deg); }
      @keyframes bob {
        0%, 100% { translate: 0 0; }
        50% { translate: 0 -3%; }
      }
      @media (prefers-reduced-motion: reduce) { img { animation: none; } }
    `,
  ],
})
export class LogoComponent {
  @Input() size = 28;
  /** A logo uploaded in the admin panel (icon name "logo"). */
  readonly override = computed(() => iconOverrides()['logo'] ?? '');
}
