import { Component, Input } from '@angular/core';

/** Emoji avatar with an optional cosmetic frame (CSS gradient ring). */
@Component({
  selector: 'app-avatar',
  standalone: true,
  template: `
    <span class="ring" [class.framed]="!!frame" [style.background]="frame || null" [style.--size.px]="size">
      <span class="face">{{ emoji || '😎' }}</span>
    </span>
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .ring {
        --size: 40px;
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
    `,
  ],
})
export class AvatarComponent {
  @Input() emoji: string | null | undefined = '😎';
  @Input() frame: string | null | undefined = null;
  @Input() size = 40;
}
