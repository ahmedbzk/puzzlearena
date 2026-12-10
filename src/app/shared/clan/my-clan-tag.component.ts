import { Component, Input, inject } from '@angular/core';
import { ClanService } from '../../core/services/clan.service';
import { ClanCrestComponent } from './clan-crest.component';

/**
 * The signed-in player's clan: badge + [TAG] (and the name when `full`).
 * Renders nothing while the player has no clan.
 */
@Component({
  selector: 'app-my-clan-tag',
  standalone: true,
  imports: [ClanCrestComponent],
  template: `
    @if (clans.clan(); as c) {
      <span class="ct" [style.--c]="c.color" [title]="c.name">
        <app-clan-crest [badge]="c.badge" [color]="c.color" [size]="size" />
        <b>[{{ c.tag }}]</b>
        @if (full) {
          <span class="nm">{{ c.name }}</span>
        }
      </span>
    }
  `,
  styles: [
    `
      :host { display: inline-flex; vertical-align: middle; }
      .ct {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 2px 10px 2px 3px;
        border-radius: 99px;
        background: color-mix(in srgb, var(--c) 26%, rgba(10, 12, 40, 0.55));
        border: 2px solid color-mix(in srgb, var(--c) 60%, transparent);
        line-height: 1;
        white-space: nowrap;
        max-width: 100%;
      }
      b { font-weight: 900; font-size: 0.95em; color: color-mix(in srgb, var(--c) 45%, #fff); letter-spacing: 0.5px; }
      .nm { font-weight: 800; font-size: 0.85em; color: #fff; overflow: hidden; text-overflow: ellipsis; }
    `,
  ],
})
export class MyClanTagComponent {
  readonly clans = inject(ClanService);
  @Input() size = 26;
  @Input() full = false;
}
