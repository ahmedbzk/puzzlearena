import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Candy-style level bar: a glossy yellow "Level N" badge clipped onto a rounded track
 * with a shiny pink fill and the XP numbers inside it.
 */
@Component({
  selector: 'app-level-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="badge">{{ label }}</span>
    <span class="track">
      <span class="fill" [style.width.%]="pct"></span>
      @if (xp) {
        <span class="xp">{{ xp }}</span>
      }
    </span>
  `,
  styles: [
    `
      :host {
        --h: 22px;
        display: inline-flex;
        align-items: center;
        width: var(--w, 280px);
        max-width: 100%;
      }
      :host(.small) { --h: 16px; }
      .badge {
        position: relative;
        z-index: 2;
        flex: none;
        margin-right: -14px;
        padding: calc(var(--h) * 0.2) calc(var(--h) * 0.6);
        border-radius: calc(var(--h) * 0.55);
        font-size: calc(var(--h) * 0.68);
        font-weight: 900;
        line-height: 1.15;
        white-space: nowrap;
        color: #7a3e00;
        background: linear-gradient(180deg, #fff3a0, #ffd43b 48%, #f5a400);
        box-shadow:
          inset 0 2px 0 rgba(255, 255, 255, 0.75),
          inset 0 -2px 0 rgba(180, 90, 0, 0.35),
          0 3px 0 #b86a00,
          0 6px 10px rgba(0, 0, 0, 0.35);
        text-shadow: 0 1px 0 rgba(255, 255, 255, 0.6);
      }
      .track {
        position: relative;
        flex: 1;
        min-width: 0;
        height: var(--h);
        padding: 2px 2px 2px 14px;
        border-radius: 99px;
        background: linear-gradient(180deg, #161a36, #2a3058);
        border: 2px solid rgba(203, 213, 225, 0.55);
        box-shadow: inset 0 3px 5px rgba(0, 0, 0, 0.5), 0 3px 8px rgba(0, 0, 0, 0.3);
        overflow: hidden;
      }
      .fill {
        position: relative;
        display: block;
        height: 100%;
        min-width: calc(var(--h) * 0.5);
        border-radius: 99px;
        background: linear-gradient(180deg, #fbcfe8 0%, #f472b6 42%, #db2777 100%);
        box-shadow: inset 0 -2px 0 rgba(120, 0, 60, 0.25), 0 0 8px rgba(244, 114, 182, 0.55);
        overflow: hidden;
        transition: width 0.8s cubic-bezier(0.2, 0.8, 0.2, 1);
      }
      /* gloss line on top */
      .fill::before {
        content: '';
        position: absolute;
        left: 5px;
        right: 5px;
        top: 2px;
        height: 30%;
        border-radius: 99px;
        background: rgba(255, 255, 255, 0.6);
      }
      /* a shine that runs along the fill */
      .fill::after {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: 50%;
        background: linear-gradient(100deg, transparent 10%, rgba(255, 255, 255, 0.55) 50%, transparent 90%);
        transform: translateX(-100%);
        animation: run 3s ease-in-out infinite;
      }
      .xp {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        padding-left: 12px;
        font-size: calc(var(--h) * 0.52);
        font-weight: 900;
        color: #fff;
        letter-spacing: 0.3px;
        text-shadow: 0 1px 0 rgba(0, 0, 0, 0.6), 0 0 4px rgba(0, 0, 0, 0.6);
      }
      @keyframes run { 0%, 40% { transform: translateX(-100%); } 100% { transform: translateX(200%); } }
      @media (prefers-reduced-motion: reduce) { .fill::after { animation: none; } }
    `,
  ],
})
export class LevelBarComponent {
  @Input({ required: true }) label = '';
  /** 0..1 */
  @Input() progress = 0;
  @Input() xp = '';

  get pct(): number {
    return Math.max(0, Math.min(1, this.progress)) * 100;
  }
}
