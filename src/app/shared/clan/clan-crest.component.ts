import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { isArtBadge } from '../../core/clan-badges';
import { GameIconComponent } from '../game-icon.component';

/**
 * A clan's badge at any size. Drawn crests stand on a soft glow in the clan's colour;
 * the older icon badges sit on a coloured tile.
 */
@Component({
  selector: 'app-clan-crest',
  standalone: true,
  imports: [GameIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (art) {
      <img
        [src]="'assets/art/clan/' + badge + (size > 96 ? '.webp' : '-128.webp')"
        [attr.srcset]="'assets/art/clan/' + badge + '-128.webp 128w, assets/art/clan/' + badge + '.webp 320w'"
        [attr.sizes]="size + 'px'"
        alt=""
        draggable="false"
        decoding="async"
      />
    } @else {
      <span class="tile"><app-icon [name]="badge || 'swords'" /></span>
    }
  `,
  host: { '[class.art]': 'art', '[style.--c]': 'color || "#14b8a6"', '[style.--s]': 'size + "px"' },
  styles: [
    `
      :host { position: relative; flex: none; display: inline-grid; place-items: center; width: var(--s); height: var(--s); line-height: 0; vertical-align: middle; }
      :host(.art)::before { content: ''; position: absolute; inset: 4%; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--c) 70%, transparent) 0, color-mix(in srgb, var(--c) 25%, transparent) 50%, transparent 70%); }
      img { position: relative; width: 100%; height: 100%; object-fit: contain; filter: drop-shadow(0 calc(var(--s) * 0.04) calc(var(--s) * 0.06) rgba(0, 0, 0, 0.45)); user-select: none; }
      .tile {
        display: grid;
        place-items: center;
        width: 100%;
        height: 100%;
        border-radius: 28%;
        font-size: calc(var(--s) * 0.58);
        background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--c) 70%, #fff), var(--c) 60%, color-mix(in srgb, var(--c) 60%, #000));
        border: max(2px, calc(var(--s) * 0.045)) solid rgba(255, 255, 255, 0.85);
        box-shadow: 0 calc(var(--s) * 0.06) 0 color-mix(in srgb, var(--c) 50%, #000), 0 8px 18px rgba(0, 0, 0, 0.4);
        app-icon { vertical-align: 0; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.4)); }
      }
    `,
  ],
})
export class ClanCrestComponent {
  @Input() badge = '';
  @Input() color: string | null | undefined = null;
  /** Pixels (width and height). */
  @Input() size = 64;

  get art(): boolean {
    return isArtBadge(this.badge);
  }
}
